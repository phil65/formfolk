import { LIMBS } from '../model/names.js'
import type { Color } from '../person/types.js'
import { type Body, heightOf, jointAt } from './body.js'
import { shade } from './colors.js'
import { drapedAt } from './drape.js'
import type { Pleats, Ring } from './piece.js'
import { addPoint, fourOf, type Sheet } from './sheet.js'

/** Skin this far above and below a ring counts as the body that the ring goes around, in metres. */
const BAND = 0.04
/** Below the edge it hangs from, free cloth goes over to its own joints within this many metres. */
const TAKEOVER = 0.1

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => x * x * (3 - 2 * x)

export type Flat = readonly [number, number]

/** One horizontal outer cross-section of a hanging ring, for layering outer garments cleanly over flared/pleated skirts. */
export interface HungHull {
  height: number
  hull: Flat[]
}

/** One previously hung garment chain with its outer ring hulls and whether it used tail drape. */
export interface HungChain {
  tail: boolean
  rings: HungHull[]
}

/** Recorded hanging envelopes of prior garments, one top-to-bottom ring list per chain. */
export type HungHulls = HungChain[]

/** Remaining vertex budget for custom garments, checked before allocating ring meshes. */
export interface VertexBudget {
  remaining: number
  limit: number
  from: string
}

const HULL_DIRS: readonly Flat[] = Array.from({ length: 48 }, (_, k) => {
  const a = (k / 48) * 2 * Math.PI
  return [Math.sin(a), Math.cos(a)] as const
})

/** Interpolates a previously hung garment chain's outer hull at `height`, returning points to union into an outer outline. */
function hullAtHeight(chain: readonly HungHull[], height: number, centre: Flat): Flat[] {
  if (!chain.length) return []
  const top = chain[0]!
  const bottom = chain.at(-1)!
  if (height > top.height + BAND || height < bottom.height - BAND) return []
  if (height >= top.height) return top.hull
  if (height <= bottom.height) return bottom.hull
  for (let i = 0; i < chain.length - 1; i++) {
    const hi = chain[i]!
    const lo = chain[i + 1]!
    if (height <= hi.height && height >= lo.height) {
      const span = hi.height - lo.height
      const t = span > 1e-6 ? (hi.height - height) / span : 0
      const pts: Flat[] = []
      for (const dir of HULL_DIRS) {
        const r = (1 - t) * farIn(hi.hull, centre, dir) + t * farIn(lo.hull, centre, dir)
        if (r > 1e-6) pts.push([centre[0] + dir[0] * r, centre[1] + dir[1] * r])
      }
      return pts
    }
  }
  return []
}

/** The convex outline of points in a plane, counter-clockwise. */
export function hullOf(points: Flat[]): Flat[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o: Flat, a: Flat, b: Flat) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: Flat[]) => {
    const out: Flat[] = []
    for (const p of list) {
      while (out.length >= 2 && cross(out.at(-2)!, out.at(-1)!, p) <= 0) out.pop()
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

/** The skin vertices of trunk and legs near a height: the body that a ring at that height goes around. */
function bodyAt(body: Body, height: number): number[] {
  const { facts, count } = body
  const limbs = [LIMBS.indexOf('torso'), LIMBS.indexOf('leg_left'), LIMBS.indexOf('leg_right')]
  for (let band = BAND; band < 1; band *= 2) {
    const vertices: number[] = []
    for (let v = 0; v < count; v++) {
      if (limbs.includes(facts.limb[v]!) && Math.abs(facts.positions[v * 3 + 1]! - height) <= band) vertices.push(v)
    }
    if (vertices.length >= 3) return vertices
  }
  return []
}

/** How far from `centre` in a direction the outline is; 0 if the direction misses it. */
export function farIn(outline: Flat[], centre: Flat, direction: Flat): number {
  const [dx, dz] = direction
  let far = 0
  for (let i = 0; i < outline.length; i++) {
    const p = outline[i]!
    const q = outline[i + 1 < outline.length ? i + 1 : 0]!
    const ex = q[0] - p[0]
    const ez = q[1] - p[1]
    const across = dx * ez - dz * ex
    if (Math.abs(across) < 1e-12) continue
    const x = p[0] - centre[0]
    const z = p[1] - centre[1]
    const t = (x * ez - z * ex) / across
    const u = (x * dz - z * dx) / across
    if (u >= -1e-9 && u <= 1 + 1e-9 && t > far) far = t
  }
  return far
}

/** Radial pleat wave in [0, 1] at direction `(dx, dz)`: 1 at a crest (`u = 0`), 0 at a trough (`u = 0.5`), symmetric. */
function pleatWave(dx: number, dz: number, pleats: Pleats): number {
  const theta = Math.atan2(dx, dz)
  const u = ((((pleats.count * theta) / (2 * Math.PI)) % 1) + 1) % 1
  const soft = 0.5 * (1 + Math.cos(2 * Math.PI * u))
  // Phase-aligned triangle wave: peaks at 1 when u = 0 or 1, troughs at 0 when u = 0.5.
  const crisp = Math.abs(2 * u - 1)
  const sharp = clamp(pleats.sharp ?? 0.5)
  return soft * (1 - sharp) + crisp * sharp
}

interface StartPoint {
  direction: Flat
  far: number
  held: Map<number, number>
  top: number
}

/** Subdivides a starting chain `sub` times per segment so pleats have enough vertices to resolve cleanly. */
function subdivideStart(start: readonly StartPoint[], closed: boolean, sub: number): StartPoint[] {
  if (sub <= 1 || start.length < 2) return [...start]
  const out: StartPoint[] = []
  const last = closed ? start.length : start.length - 1
  for (let i = 0; i < last; i++) {
    const a = start[i]!
    const b = start[(i + 1) % start.length]!
    for (let s = 0; s < sub; s++) {
      const t = s / sub
      const dx = a.direction[0] * (1 - t) + b.direction[0] * t
      const dz = a.direction[1] * (1 - t) + b.direction[1] * t
      const len = Math.hypot(dx, dz) || 1
      const held = new Map<number, number>()
      for (const [joint, weight] of a.held) held.set(joint, (held.get(joint) ?? 0) + (1 - t) * weight)
      for (const [joint, weight] of b.held) held.set(joint, (held.get(joint) ?? 0) + t * weight)
      out.push({
        direction: [dx / len, dz / len],
        far: a.far * (1 - t) + b.far * t,
        held,
        top: a.top * (1 - t) + b.top * t,
      })
    }
  }
  if (!closed) out.push(start.at(-1)!)
  return out
}

/**
 * Free cloth below edges of a sheet: ring after ring at its level, each vertex straight under the one above or
 * further out where the body with what it wears (`under`) is wider, never nearer to that than the ring's `out`.
 * `under` then knows of the rings too. `tail`: `Cut.tail`.
 */
export function hangFrom(
  body: Body,
  sheet: Sheet,
  chains: readonly { vertices: number[]; closed: boolean }[],
  rings: readonly Ring[],
  under: Float32Array,
  color: Color,
  tail = false,
  hulls?: HungHulls,
  budget?: VertexBudget,
): void {
  const centre: Flat = [0, jointAt(body.facts, 'hips')[2]]
  const { positions } = body.facts
  const { normals } = body
  const priorHulls = hulls ? hulls.slice() : []
  const down = [...rings]
    .sort((a, b) => a.level - b.level)
    .map((ring) => {
      const height = heightOf(body, ring.level)
      const around = bodyAt(body, height)
      // The body with what it wears: skin vertices pushed by `under`, plus the exact hulls of earlier hanging garments.
      const points: Flat[] = around.map((v): Flat => {
        const worn = under[v]!
        return [positions[v * 3]! + worn * normals[v * 3]!, positions[v * 3 + 2]! + worn * normals[v * 3 + 2]!]
      })
      for (const prior of priorHulls) points.push(...hullAtHeight(prior.rings, height, centre))
      const outline = hullOf(points)
      return { height, around, outline, out: ring.out, spread: ring.spread ?? 0, pleats: ring.pleats }
    })
  const maxPleats = down.reduce(
    (most, { pleats }) => (pleats && pleats.depth > 0 ? Math.max(most, pleats.count) : most),
    0,
  )
  // Enforce custom garment vertex budget BEFORE allocating any subdivided ring vertices or triangles.
  if (budget) {
    let planned = sheet.positions.length / 3
    for (const chain of chains) {
      const rawLen = chain.vertices.length
      const sub = maxPleats > 0 && rawLen >= 2 ? Math.max(1, Math.min(4, Math.ceil((maxPleats * 8) / rawLen))) : 1
      const ringLen = chain.closed ? rawLen * sub : (rawLen - 1) * sub + 1
      planned += ringLen * down.length
    }
    if (planned > budget.remaining) {
      const projected = budget.limit - budget.remaining + planned
      throw new Error(
        `Custom garment "${budget.from}" would produce ${projected.toLocaleString('en-US')} vertices (limit ${budget.limit.toLocaleString('en-US')}): use fewer rings, pleats or pieces`,
      )
    }
  }
  // Only switch a closed outer coat/jacket from tail drape to skirt drape when an actual skirt/dress (non-tail) is underneath.
  const overSkirt = priorHulls.some((c) => !c.tail)
  // Track cloth thickness over body vertices below the hang seam (hulls handle hanging-over-hanging clearance).
  const envelope = new Map<number, number>()
  for (const chain of chains) {
    let above = chain.vertices
    const rawStart = above.map((v): StartPoint => {
      const x = sheet.positions[v * 3]! - centre[0]
      const z = sheet.positions[v * 3 + 2]! - centre[1]
      const far = Math.sqrt(x * x + z * z) || 1
      const held = new Map<number, number>()
      for (let k = 0; k < 4; k++) {
        const joint = sheet.joints[v * 4 + k]!
        held.set(joint, (held.get(joint) ?? 0) + sheet.weights[v * 4 + k]!)
      }
      return { direction: [x / far, z / far], far, held, top: sheet.positions[v * 3 + 1]! }
    })
    const sub =
      maxPleats > 0 && rawStart.length >= 2 ? Math.max(1, Math.min(4, Math.ceil((maxPleats * 8) / rawStart.length))) : 1
    const start = subdivideStart(rawStart, chain.closed, sub)
    const far = start.map((vertex) => vertex.far)
    const recorded: HungHull[] = []
    const startHeight = start.length ? start.reduce((sum, p) => sum + p.top, 0) / start.length : Infinity
    if (start.length >= 3) {
      recorded.push({
        height: startHeight,
        hull: hullOf(
          start.map(({ direction, far: r }): Flat => [centre[0] + direction[0] * r, centre[1] + direction[1] * r]),
        ),
      })
    }
    const chainTail = tail && !(chain.closed && overSkirt)
    down.forEach(({ height, around, outline, out, spread, pleats }, ringIndex) => {
      for (let i = 0; i < start.length; i++) {
        far[i] = Math.max(far[i]!, start[i]!.far + spread, farIn(outline, centre, start[i]!.direction) + out)
      }
      if (chain.closed) {
        for (let pass = 0; pass < 2; pass++) {
          const before = far.slice()
          for (let i = 0; i < far.length; i++) {
            const beside = (before[(i + far.length - 1) % far.length]! + before[(i + 1) % far.length]!) / 2
            far[i] = Math.max(far[i]!, 0.7 * before[i]! + 0.3 * beside)
          }
        }
      }
      const hasPleats = pleats !== undefined && pleats.count > 0 && pleats.depth > 0
      const pleatOut = hasPleats ? pleats.depth : 0
      const ringHull = hullOf(
        start.map(({ direction }, i): Flat => [
          centre[0] + direction[0] * (far[i]! + pleatOut),
          centre[1] + direction[1] * (far[i]! + pleatOut),
        ]),
      )
      if (ringHull.length >= 3) recorded.push({ height, hull: ringHull })
      for (const v of around) {
        // Above the hang seam, the garment's cut already recorded exact skin reach; below, record cloth thickness only
        // (never balloon leg-vertex normals to a flared hoop; `hulls` carries exact radial clearance for outer hanging layers).
        if (positions[v * 3 + 1]! > startHeight - 0.015) continue
        envelope.set(v, Math.max(envelope.get(v) ?? 0, under[v]! + out))
      }
      const now = start.map(({ direction, held, top }, i) => {
        let radius = far[i]!
        let tint = color
        if (hasPleats) {
          const wave = pleatWave(direction[0], direction[1], pleats)
          radius += pleats.depth * wave
          const fold = (1 - wave) * Math.min(1, pleats.depth / 0.018)
          if (fold > 0.01) tint = shade(color, 0.16 * fold)
        }
        const x = centre[0] + direction[0] * radius
        const z = centre[1] + direction[1] * radius
        const free = smooth(clamp((top - height) / TAKEOVER))
        const weighted = new Map<number, number>()
        for (const [joint, weight] of held) weighted.set(joint, (1 - free) * weight)
        for (const [joint, weight] of drapedAt(body, x, height, z, chainTail)) {
          weighted.set(joint, (weighted.get(joint) ?? 0) + free * weight)
        }
        const position = [x, height, z] as const
        return addPoint(sheet, { position, ...fourOf(weighted) }, tint)
      })
      if (ringIndex === 0 && sub > 1) {
        const last = chain.closed ? above.length : above.length - 1
        const mid = Math.floor(sub / 2)
        for (let i = 0; i < last; i++) {
          const j = (i + 1) % above.length
          const n = (k: number) => now[(i * sub + k) % now.length]!
          for (let k = 0; k < mid; k++) {
            sheet.index.push(above[i]!, n(k), n(k + 1))
            sheet.source.push(-1)
          }
          sheet.index.push(above[j]!, above[i]!, n(mid))
          sheet.source.push(-1)
          for (let k = mid; k < sub; k++) {
            sheet.index.push(above[j]!, n(k), n(k + 1))
            sheet.source.push(-1)
          }
        }
      } else {
        const last = chain.closed ? now.length : now.length - 1
        for (let i = 0; i < last; i++) {
          const j = (i + 1) % now.length
          sheet.index.push(above[j]!, above[i]!, now[i]!, above[j]!, now[i]!, now[j]!)
          sheet.source.push(-1, -1)
        }
      }
      above = now
    })
    if (hulls && recorded.length) hulls.push({ tail: chainTail, rings: recorded })
  }
  // What hangs later lies over these rings: record the widest outer envelope over each vertex.
  for (const [v, reach] of envelope) under[v] = Math.max(under[v]!, reach)
}
