/** A box, its edges sharp or round. */
import type { Rgb } from '../figure/colors.js'
import { add, scaled, sub, unit } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import type { Cut, Hang } from './mesh.js'
import { clamp } from './tools.js'

/** An edge rounder than this many metres gets rows of its own. */
const SHARP = 0.0005
/** Rows on each side of a round edge that is cut into so many strips, closer together towards the edge itself. */
const EDGE = { 2: [0, 1], 4: [0, 0.586, 1], 8: [0, 0.2, 0.42, 0.68, 1] }

/**
 * Its edges cut flat: the six sides, and between them strips and corners that share their vertices. A side is much larger
 * than a strip, so it stays flat to the eye and the strip looks round.
 */
function bevelled(edge: number, core: Vec3, vertex: (at: Vec3) => number, face: Cut['face']): void {
  const ends = [-1, 1] as const
  /** The corner of a side: `a` is the axis it looks along. */
  const corner = (a: number, signs: Vec3) =>
    vertex([0, 1, 2].map((b) => signs[b]! * (core[b]! + (a === b ? edge : 0))) as unknown as Vec3)
  const key = (a: number, signs: Vec3) => `${a} ${signs.join()}`
  const known = new Map<string, number>()
  for (const x of ends)
    for (const y of ends)
      for (const z of ends) for (const a of [0, 1, 2]) known.set(key(a, [x, y, z]), corner(a, [x, y, z]))
  const at = (a: number, signs: Vec3) => known.get(key(a, signs))!
  const signs = (a: number, s: number, b: number, t: number, u: number): Vec3 => {
    const out = [u, u, u]
    ;[out[a], out[b]] = [s, t]
    return out as unknown as Vec3
  }
  /** Four corners, outside to the front when `out` is above 0. */
  const quad = ([p, q, r, s]: readonly number[], out: number) => {
    const all = out > 0 ? [p!, q!, r!, s!] : [s!, r!, q!, p!]
    face(all[0]!, all[1]!, all[2]!)
    face(all[0]!, all[2]!, all[3]!)
  }
  for (const a of [0, 1, 2]) {
    const b = (a + 1) % 3
    for (const s of ends) {
      const side = (t: number, u: number) => at(a, signs(a, s, b, t, u))
      quad([side(-1, -1), side(1, -1), side(1, 1), side(-1, 1)], s)
      // The strip between this side and the next one, along the third axis.
      for (const t of ends) {
        const [one, other] = [a, b].map((of) => (u: number) => at(of, signs(a, s, b, t, u))) as [
          (u: number) => number,
          (u: number) => number,
        ]
        quad([one(-1), other(-1), other(1), one(1)], s * t)
      }
    }
  }
  for (const x of ends)
    for (const y of ends)
      for (const z of ends) {
        const [p, q, r] = [0, 1, 2].map((a) => at(a, [x, y, z])) as [number, number, number]
        if (x * y * z > 0) face(p, q, r)
        else face(r, q, p)
      }
}

/** `half` of its size, `place` puts a corner of it where it stands. */
export function boxOn(
  cut: Cut,
  half: Vec3,
  round: number,
  place: (at: Vec3) => Vec3,
  color: Rgb,
  hang: (at: Vec3) => Hang,
  steps: 1 | 2 | 4 | 8 = 8,
): void {
  const edge = round < SHARP ? 0 : Math.min(round, ...half)
  const core = half.map((x) => x - edge) as [number, number, number]
  if (edge > 0 && steps === 1) {
    const vertex = (at: Vec3) => cut.point(place(at), color, hang(place(at)))
    bevelled(edge, core, vertex, (i, j, k) => cut.face(i, j, k))
    return
  }
  // A round edge is one skin with its neighbours, a sharp one has the vertices of each side for itself.
  const known = new Map<string, number>()
  const vertex = (on: Vec3): number => {
    const inner = on.map((x, a) => clamp(x, -core[a]!, core[a]!)) as [number, number, number]
    const at = edge > 0 ? add(inner, scaled(unit(sub(on, inner)), edge)) : on
    const key = at.map((x) => Math.round(x * 1e6)).join()
    const found = edge > 0 ? known.get(key) : undefined
    if (found !== undefined) return found
    const there = place(at)
    const made = cut.point(there, color, hang(there))
    known.set(key, made)
    return made
  }
  const rows = (a: number) => {
    const end = half[a]!
    if (edge === 0) return [-end, end]
    const near = EDGE[steps as 2 | 4 | 8].map((t) => t * edge - end)
    return [...near, ...near.map((x) => -x).toReversed()]
  }
  for (const a of [0, 1, 2]) {
    const [b, c] = [(a + 1) % 3, (a + 2) % 3]
    const [across, up] = [rows(b), rows(c)]
    for (const side of [1, -1]) {
      const grid = up.map((v) =>
        across.map((u) => {
          const on: [number, number, number] = [0, 0, 0]
          ;[on[a], on[b], on[c]] = [side * half[a]!, u, v]
          return vertex(on)
        }),
      )
      const face = (i: number, j: number, k: number) => {
        // Where a round edge leaves no flat side its rows fall together.
        if (i === j || j === k || k === i) return
        if (side > 0) cut.face(i, j, k)
        else cut.face(i, k, j)
      }
      for (let r = 0; r + 1 < up.length; r++) {
        for (let q = 0; q + 1 < across.length; q++) {
          const [p1, p2, p3, p4] = [grid[r]![q]!, grid[r]![q + 1]!, grid[r + 1]![q + 1]!, grid[r + 1]![q]!]
          face(p1, p2, p3)
          face(p1, p3, p4)
        }
      }
    }
  }
}
