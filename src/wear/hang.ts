import { LIMBS } from '../model/names.js'
import type { Color } from '../person/types.js'
import { type Body, heightOf, jointAt } from './body.js'
import { drapedAt } from './drape.js'
import type { Ring } from './piece.js'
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
      return { height, around, outline, out: ring.out }
    })
  for (const chain of chains) {
    let above = chain.vertices
    const start = above.map((v) => {
      const x = sheet.positions[v * 3]! - centre[0]
      const z = sheet.positions[v * 3 + 2]! - centre[1]
      const far = Math.sqrt(x * x + z * z) || 1
      const held = new Map<number, number>()
      for (let k = 0; k < 4; k++) {
        const joint = sheet.joints[v * 4 + k]!
        held.set(joint, (held.get(joint) ?? 0) + sheet.weights[v * 4 + k]!)
      }
      return { direction: [x / far, z / far] as Flat, far, held, top: sheet.positions[v * 3 + 1]! }
    })
    const far = start.map((vertex) => vertex.far)
    for (const { height, outline, out } of down) {
      for (let i = 0; i < start.length; i++) {
        far[i] = Math.max(far[i]!, farIn(outline, centre, start[i]!.direction) + out)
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
      const now = start.map(({ direction, held, top }, i) => {
        const x = centre[0] + direction[0] * far[i]!
        const z = centre[1] + direction[1] * far[i]!
        const free = smooth(clamp((top - height) / TAKEOVER))
        const weighted = new Map<number, number>()
        for (const [joint, weight] of held) weighted.set(joint, (1 - free) * weight)
        for (const [joint, weight] of drapedAt(body, x, height, z, tail)) {
          weighted.set(joint, (weighted.get(joint) ?? 0) + free * weight)
        }
        const position = [x, height, z] as const
        return addPoint(sheet, { position, ...fourOf(weighted) }, color)
      })
      const last = chain.closed ? now.length : now.length - 1
      for (let i = 0; i < last; i++) {
        const j = (i + 1) % now.length
        sheet.index.push(above[j]!, above[i]!, now[i]!, above[j]!, now[i]!, now[j]!)
        sheet.source.push(-1, -1)
      }
      above = now
    }
  }
  // What hangs later lies over these rings: over each vertex by the widest ring near it.
  const more = new Map<number, number>()
  for (const { around, out } of down) for (const v of around) more.set(v, Math.max(more.get(v) ?? 0, out))
  for (const [v, out] of more) under[v]! += out
}
