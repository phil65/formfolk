/** A box, its edges sharp or round. */
import type { Rgb } from '../figure/colors.js'
import { add, scaled, sub, unit } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import type { Cut, Hang } from './mesh.js'
import { clamp } from './tools.js'

/** An edge rounder than this many metres gets rows of its own. */
const SHARP = 0.0005
/** On each side of a round edge so many rows, closer together towards the edge itself. */
const EDGE = [0, 0.2, 0.42, 0.68, 1]

/** `half` of its size, `place` puts a corner of it where it stands. */
export function boxOn(
  cut: Cut,
  half: Vec3,
  round: number,
  place: (at: Vec3) => Vec3,
  color: Rgb,
  hang: (at: Vec3) => Hang,
): void {
  const edge = round < SHARP ? 0 : Math.min(round, ...half)
  const core = half.map((x) => x - edge) as [number, number, number]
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
    const near = EDGE.map((t) => t * edge - end)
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
