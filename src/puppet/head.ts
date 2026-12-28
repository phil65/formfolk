/** The head as a surface that flat pieces are laid on: a large egg, a little flat from front to back. */
import { mix, rgb, type Rgb } from '../figure/colors.js'
import { add, cross, scaled, sub, unit } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import type { Person } from '../person/types.js'
import type { Bones } from './joints.js'
import { ball, clamp, type Cut, type Hang, loft, type Ring } from './mesh.js'
import { fieldOf, type Sizes, skinOf } from './sizes.js'

/** Fuller than an egg at its corners, seen from the front. */
const FULL = 0.045

export class Head {
  constructor(readonly sizes: Sizes['head']) {}

  /** Where the surface is in a direction (of length 1, y up, z to the front). */
  at([x, y, z]: Vec3): Vec3 {
    const { y: middle, tall, wide, deep, full } = this.sizes
    const f = 1 + 4 * FULL * (x * x * y * y + 0.5 * y * y * z * z)
    // Wider below the middle: cheeks.
    const cheeks = 1 - full * 2.6 * y * (1 - y * y)
    return [x * wide * f * cheeks, middle + y * tall * f, z * deep * f * cheeks]
  }

  /** The direction that goes straight out of the surface there. */
  out(way: Vec3): Vec3 {
    const side = unit(Math.abs(way[1]) < 0.9 ? cross([0, 1, 0], way) : cross([0, 0, 1], way))
    const up = cross(way, side)
    const near = (by: Vec3) => this.at(unit(add(way, scaled(by, 0.01))))
    const here = this.at(way)
    return unit(cross(sub(near(side), here), sub(near(up), here)))
  }

  /** The direction to a place in the face, given as seen from the front in halves of the head's height. */
  way(x: number, y: number): Vec3 {
    const { y: middle, tall } = this.sizes
    const goal = [x * tall, y * tall] as const
    let [a, b] = [x, y]
    let way: Vec3 = [0, 0, 1]
    for (let i = 0; i < 16; i++) {
      const flat = Math.sqrt(a * a + b * b)
      if (flat > 0.97) [a, b] = [(a * 0.97) / flat, (b * 0.97) / flat]
      way = [a, b, Math.sqrt(1 - a * a - b * b)]
      const at = this.at(way)
      a += (goal[0] - at[0]) / tall
      b += (goal[1] - (at[1] - middle)) / tall
    }
    return way
  }

  /** A place in the face, `over` the skin (in halves of the head's height, as `x` and `y`). */
  face(x: number, y: number, over = 0): Vec3 {
    const way = this.way(x, y)
    return add(this.at(way), scaled(this.out(way), over * this.sizes.tall))
  }
}

/** Red under the skin, less of it seen through dark skin. */
export const redOf = (skin: Rgb): Rgb => mix(skin, rgb('#d0605c'), 0.35 + 0.3 * ((skin[0] + skin[1] + skin[2]) / 765))
export const shadeOf = (skin: Rgb, by: number): Rgb => mix(skin, rgb('#5a2f2a'), by)

/** The head itself with its ears and nose. */
export function headOn(cut: Cut, head: Head, bones: Bones, person: Person): void {
  const field = fieldOf(person)
  const skin = skinOf(person)
  const hang: Hang = [[bones.bone('head'), 1]]
  const { y, tall } = head.sizes
  const rows = 24
  const rings = Array.from({ length: rows + 1 }, (_, r): Ring => {
    // Rows closer together at both ends, where the surface turns away.
    const t = clamp((2 * r) / rows - 1, -0.995, 0.995)
    const up = t * (1.5 - 0.5 * t * t)
    const flat = Math.sqrt(1 - up * up)
    const [x, high] = head.at([flat, up, 0])
    const [, , z] = head.at([0, up, flat])
    return { at: [0, high, 0], u: [0, 0, z], v: [x, 0, 0] }
  })
  loft(cut, rings, { color: skin, hang: () => hang, segments: 40 })

  const ear = tall * (1 + 0.12 * field('ears', 'size'))
  for (const side of [1, -1]) {
    const at = head.at(unit([side, -0.1, -0.08]))
    ball(
      cut,
      at,
      [
        [0.05 * ear * side, 0, 0.03 * ear],
        [0, 0, 0.13 * ear],
        [0, 0.18 * ear, 0],
      ],
      skin,
      hang,
      12,
    )
    const inside = add(at, [0.03 * ear * side, 0, 0.035 * ear])
    ball(
      cut,
      inside,
      [
        [0.035 * ear * side, 0, 0],
        [0, 0, 0.07 * ear],
        [0, 0.11 * ear, 0],
      ],
      shadeOf(skin, 0.22),
      hang,
      10,
    )
  }

  const wide = 0.085 * tall * (1 + 0.14 * field('nose', 'width'))
  const long = 0.13 * tall * (1 + 0.14 * field('nose', 'length'))
  const deep = 0.13 * tall * (1 + 0.18 * field('nose', 'depth'))
  const top = head.face(0, 0.02)
  const before = cut.positions.length / 3
  // A drop: narrow between the eyes, round at its tip.
  const nose = Array.from({ length: 8 }, (_, i): Ring => {
    const t = clamp(i / 7, 0.02, 0.98)
    const round = t < 0.7 ? 0.3 + 0.7 * (t / 0.7) : Math.sqrt(Math.max(0, 1 - ((t - 0.7) / 0.3) ** 2))
    const at = head.face(0, (top[1] - 2 * long * t - y) / tall)
    return {
      at: [0, at[1], at[2]],
      u: [wide * round, 0, 0],
      v: [0, 0, deep * round * (0.35 + 0.65 * Math.min(1, t / 0.7))],
    }
  })
  loft(cut, nose, { color: shadeOf(skin, 0.13), hang: () => hang, segments: 14 })
  for (const side of ['l', 'r'] as const) {
    for (let v = before; v < cut.positions.length / 3; v++) {
      const at: Vec3 = [cut.positions[v * 3]!, cut.positions[v * 3 + 1]!, cut.positions[v * 3 + 2]!]
      cut.moves(v, `nose_wrinkler_${side}`, add(at, [0, 0.03 * tall, 0]))
    }
  }
}
