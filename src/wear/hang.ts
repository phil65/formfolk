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
): void {
  const centre: Flat = [0, jointAt(body.facts, 'hips')[2]]
  const { positions } = body.facts
  const { normals } = body
  const down = [...rings]
    .sort((a, b) => a.level - b.level)
    .map((ring) => {
      const height = heightOf(body, ring.level)
      const around = bodyAt(body, height)
      // The body with what it wears: each vertex as far out as the clothes over it lie.
      const outline = hullOf(
        around.map((v): Flat => {
          const worn = under[v]!
          return [positions[v * 3]! + worn * normals[v * 3]!, positions[v * 3 + 2]! + worn * normals[v * 3 + 2]!]
        }),
      )
      return { height, around, outline, out: ring.out, spread: ring.spread ?? 0, pleats: ring.pleats }
    })
  const maxPleats = down.reduce(
    (most, { pleats }) => (pleats && pleats.depth > 0 ? Math.max(most, pleats.count) : most),
    0,
  )
  // Track the widest actual hanging cloth reach over each body vertex across all chains and rings.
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
      for (const v of around) {
        const vx = positions[v * 3]! - centre[0]
        const vz = positions[v * 3 + 2]! - centre[1]
        const vr = Math.hypot(vx, vz)
        if (vr <= 1e-6) continue
        // Only outward-facing body vertices form the hull; inner-thigh normals face the other leg.
        const radial = (vx * normals[v * 3]! + vz * normals[v * 3 + 2]!) / vr
        if (radial <= 0.35) continue
        const ringR = farIn(ringHull, centre, [vx / vr, vz / vr])
        const beforeR = Math.hypot(vx + under[v]! * normals[v * 3]!, vz + under[v]! * normals[v * 3 + 2]!)
        const needed = Math.max(under[v]! + out + pleatOut, under[v]! + Math.max(0, ringR - beforeR))
        envelope.set(v, Math.max(envelope.get(v) ?? 0, needed))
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
        for (const [joint, weight] of drapedAt(body, x, height, z, tail)) {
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
  }
  // What hangs later lies over these rings: record the widest outer envelope over each vertex.
  for (const [v, reach] of envelope) under[v] = Math.max(under[v]!, reach)
}
