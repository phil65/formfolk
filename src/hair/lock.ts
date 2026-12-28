import type { Rgb } from '../figure/colors.js'
import { add, cross, scaled, sub, unit } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import { type Mesh, point } from './mesh.js'

/**
 * A strand of hair as data: a middle line from root to tip, and at each of its points which way is outward and how
 * wide and thick the strand is there. A hair style is a function that yields these; `sweep` makes them a surface.
 */
export interface Lock {
  points: Vec3[]
  /** Away from the head at each point: the side of the lock that one sees. */
  out: Vec3[]
  /** Metres across at each point. */
  wide: number[]
  /** Metres its middle stands over its edges. */
  thick: number[]
  /** The first point that hangs free of the head, if any does: from there on the body is in its way. */
  loose?: number
  /** sRGB at the root and at the tip. */
  color: Rgb
  tip: Rgb
  /** The colour its edges fade to; left out, they are a darker shade of its own. */
  edge?: Rgb
}

const shade = (color: Rgb, by: number): Rgb => [color[0] * by, color[1] * by, color[2] * by]
const blend = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]

/** How much darker the edges of a lock are than its ridge: what makes strands show without a lamp. */
const EDGE = 0.82

/** A lock as a ridge: two edges that tuck under their neighbours and a middle line that stands out. */
export function sweep(mesh: Mesh, lock: Lock): void {
  const { points, out, wide, thick } = lock
  const last = points.length - 1
  const rings: [number, number, number][] = []
  for (let i = 0; i <= last; i++) {
    const along = unit(sub(points[Math.min(last, i + 1)]!, points[Math.max(0, i - 1)]!))
    const side = unit(cross(along, out[i]!))
    const up = unit(cross(side, along))
    const half = scaled(side, wide[i]! / 2)
    const sunk = scaled(up, -0.6 * thick[i]!)
    const color = blend(lock.color, lock.tip, i / last)
    const edge = lock.edge ?? shade(color, EDGE)
    rings.push([
      point(mesh, add(sub(points[i]!, half), sunk), edge),
      point(mesh, add(points[i]!, scaled(up, thick[i]!)), color),
      point(mesh, add(add(points[i]!, half), sunk), edge),
    ])
  }
  for (let i = 0; i < last; i++) {
    const [a, b, c] = rings[i]!
    const [d, e, f] = rings[i + 1]!
    mesh.index.push(a, b, d, b, e, d, b, c, e, c, f, e)
  }
}
