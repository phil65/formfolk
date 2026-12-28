/** Arms with mittens and legs with shoes, and the sleeves, trouser legs and shafts on them. */
import { rgb, type Rgb } from '../figure/colors.js'
import { add, dot, length, scaled, sub, unit } from '../figure/math.js'
import type { JointName, Vec3 } from '../figure/types.js'
import { USUAL } from '../person/shapes.js'
import type { Garment, Shoes, Top } from '../person/types.js'
import type { Bones } from './joints.js'
import { around, ball, clamp, type Cut, type Hang, lerp, loft, type Ring, smooth } from './mesh.js'
import type { Sizes } from './sizes.js'
import { darker } from './trunk.js'

type Side = 'left' | 'right'
export const SIDES: readonly Side[] = ['left', 'right']
const signOf = (side: Side) => (side === 'left' ? 1 : -1)

interface Tube {
  /** 0 the shoulder or the hip, 0.5 the elbow or the knee, 1 the wrist or the ankle. */
  from: number
  to: number
  /** How thick it is there: a radius. */
  thick: (along: number) => number
  color: Rgb
}

/** A round limb over two bones; where it begins at its root it has a round end, which turns inside the trunk. */
function tubeOn(cut: Cut, bones: Bones, joints: readonly [JointName, JointName, JointName], tube: Tube): void {
  const [root, middle, end] = joints
  const { from, to, thick, color } = tube
  const at = (along: number): Vec3 =>
    along < 0.5 ? bones.between(root, middle, along * 2) : bones.between(middle, end, along * 2 - 1)
  const way = unit(sub(bones.at(middle), bones.at(root)))
  const front: Vec3 = [0, 0, 1]
  const beside: Vec3 = [-way[1], way[0], 0]
  const ring = (place: Vec3, radius: number): Ring => ({
    at: place,
    u: scaled(beside, radius),
    v: scaled(front, radius),
  })
  const whole = length(sub(bones.at(end), bones.at(root)))
  const along = [0.08, 0.2, 0.32, 0.4, 0.45, 0.5, 0.55, 0.6, 0.68, 0.8, 0.92].filter(
    (t) => t > from + 0.02 && t < to - 0.02,
  )
  const round =
    from === 0
      ? [0.03, 0.14, 0.28, 0.4].map((t) => {
          const [c, s] = around(t * 0.5)
          return ring(add(at(0), scaled(way, -c * thick(0))), s * thick(0))
        })
      : []
  const rings = [...round, ...[from, ...along, to].map((t) => ring(at(t), thick(t)))]
  const alongOf = (place: Vec3) => clamp(length(sub(place, bones.at(root))) / whole)
  // Everything of a ring follows its middle: a limb bends as a whole.
  const hangs = new Map<Ring, Hang>()
  for (const one of rings) hangs.set(one, bones.limb(root, middle, round.includes(one) ? 0 : alongOf(one.at)))
  const hang = (place: Vec3): Hang => {
    const level = (one: Ring) => Math.abs(dot(sub(place, one.at), way))
    return hangs.get(rings.reduce((best, one) => (level(one) < level(best) ? one : best)))!
  }
  loft(cut, rings, { color, hang, segments: 16, start: from > 0, end: true })
}

const armOf = (side: Side) => [`${side}_arm`, `${side}_elbow`, `${side}_hand`] as const
const legOf = (side: Side) => [`${side}_leg`, `${side}_knee`, `${side}_foot`] as const

/** A sleeve: a tube that widens to its cuff, thicker with every layer. */
export function sleevesOn(cut: Cut, bones: Bones, top: Top, layer: number): void {
  const { arm, height } = bones.sizes
  const usual = USUAL[top.kind]
  const color = rgb(top.color ?? usual.color)
  // An outer sleeve is a little shorter: the cuff of the one under it shows.
  const to = lerp(0.14, 0.96, top.sleeves ?? usual.sleeves) - (layer > 0 ? 0.05 : 0)
  const loose = 0.012 * (top.fit ?? USUAL.fit) * height
  const thick = (t: number) => arm.thick + (0.004 + 0.005 * layer) * height + loose * t + 0.006 * height * t
  for (const side of SIDES) {
    tubeOn(cut, bones, armOf(side), { from: 0, to, thick, color })
    if (top.kind === 'shirt') continue
    const cuff = (t: number) => thick(t) + 0.0025 * height
    tubeOn(cut, bones, armOf(side), { from: to - 0.075, to: to + 0.004, thick: cuff, color: darker(color, 0.16) })
  }
}

/** Bare arms with a mitten each: it closes with the index finger, so a fist is a fist and a pointing hand is flat. */
export function armsOn(cut: Cut, bones: Bones, skin: Rgb): void {
  const { arm, hand } = bones.sizes
  for (const side of SIDES) {
    const joints = armOf(side)
    tubeOn(cut, bones, joints, { from: 0, to: 1, thick: (t) => arm.thick * lerp(1, 0.72, t), color: skin })
    const wrist = bones.at(`${side}_hand`)
    const way = unit(sub(wrist, bones.at(`${side}_elbow`)))
    const flat: Vec3 = [-way[1], way[0], 0]
    const palm = bones.bone(`${side}_hand`)
    const [first, second] = [bones.bone(`${side}_hand_index_1`), bones.bone(`${side}_hand_index_2`)]
    const rows = 9
    const rings = Array.from({ length: rows + 1 }, (_, r): Ring => {
      const [c, s] = around((0.5 * clamp(r, 0.03, rows - 0.03)) / rows)
      const along = 0.95 - 1.15 * c
      const wide = s * (1 - 0.12 * c)
      return {
        at: add(wrist, scaled(way, along * hand)),
        ...{ u: [0, 0, 0.82 * hand * wide], v: scaled(flat, 0.52 * hand * wide), square: 0.04 },
      }
    })
    const hang = (at: Vec3): Hang => {
      const along = dot(sub(at, wrist), way) / hand
      const [fingers, tips] = [smooth(along, 0.65, 1.0), smooth(along, 1.15, 1.45)]
      return [
        [palm, 1 - fingers],
        [first, fingers * (1 - tips)],
        [second, fingers * tips],
      ]
    }
    loft(cut, rings, { color: skin, hang, segments: 16 })
    // The thumb, forward and a little down.
    const lean = unit(add(scaled(way, 0.75), [0, 0, 0.75]))
    const across = unit([-lean[1] * lean[2], 0, lean[1] * lean[0]])
    const thumb = add(wrist, add(scaled(way, 0.78 * hand), [0, 0, 0.74 * hand]))
    ball(
      cut,
      thumb,
      [scaled(across, 0.27 * hand), scaled(flat, 0.29 * hand), scaled(lean, 0.52 * hand)],
      skin,
      [[bones.bone(`${side}_hand_thumb_1`), 1]],
      12,
    )
  }
}

/** Bare legs, thin: they show under a skirt and out of short trousers. */
export function legsOn(cut: Cut, bones: Bones, skin: Rgb): void {
  const { leg } = bones.sizes
  const thick = (t: number) => leg * lerp(0.86, 0.56, t)
  for (const side of SIDES) tubeOn(cut, bones, legOf(side), { from: 0, to: 1, thick, color: skin })
}

/** How thick a thigh is under its joint, with what is worn on it. */
export function thighUnder(
  { leg, height }: Sizes,
  bottom: Extract<Garment, { kind: 'trousers' | 'skirt' }> | undefined,
) {
  if (bottom?.kind === 'trousers') return leg * (0.98 + 0.12 * (bottom.fit ?? USUAL.fit))
  return 0.86 * leg + (bottom ? 0.003 * height : 0)
}

export function trousersOn(cut: Cut, bones: Bones, trousers: Extract<Garment, { kind: 'trousers' | 'skirt' }>): void {
  const { leg, height } = bones.sizes
  const color = rgb(trousers.color ?? USUAL.trousers.color)
  const [fit, flare] = [trousers.fit ?? USUAL.fit, trousers.flare ?? USUAL.trousers.flare]
  const to = lerp(0.12, 1.04, trousers.length ?? USUAL.trousers.length)
  const wide = 0.98 + 0.12 * fit
  const thick = (t: number) => leg * lerp(wide, wide * (0.86 + 0.1 * fit), t) + 0.03 * flare * height * t * t
  for (const side of SIDES) tubeOn(cut, bones, legOf(side), { from: 0, to: Math.min(to, 1), thick, color })
}

/** One row of a foot: how high, from where to where along it, and how wide. */
interface Row {
  y: number
  heel: number
  toe: number
  wide: number
}

/**
 * Feet or shoes. An actor rolls a foot about its heel, 0.4 of the way from ankle to toes behind the ankle, and about the
 * joint of the toes: the outline is made to those places.
 */
export function feetOn(cut: Cut, bones: Bones, skin: Rgb, shoes: Shoes | undefined): void {
  const s = bones.sizes
  const usual = USUAL[shoes?.kind ?? 'shoes']
  const color = shoes ? rgb(shoes.color ?? usual.color) : skin
  const sandals = shoes?.kind === 'sandals'
  for (const side of SIDES) {
    const [ankle, toe] = [bones.at(`${side}_foot`), bones.at(`${side}_toe_base`)]
    const [foot, toes] = [bones.bone(`${side}_foot`), bones.bone(`${side}_toe_base`)]
    const hang = ([, , z]: Vec3): Hang => {
      const share = smooth(z - ankle[2], 0.86 * s.foot, 1.14 * s.foot)
      return [
        [foot, 1 - share],
        [toes, share],
      ]
    }
    const ring = ({ y, heel, toe: tip, wide }: Row): Ring => ({
      at: [toe[0] + signOf(side) * 0.06 * s.foot, y, ankle[2] + ((heel + tip) / 2) * s.foot],
      ...{ u: [wide * s.foot, 0, 0], v: [0, 0, ((tip - heel) / 2) * s.foot], square: 0.05 },
    })
    // Under the skin of a bare foot a thin sole too: it stands on the floor, and is none.
    const floor = -s.sole
    const top = 1.15 * s.ankle
    const out = shoes && !sandals ? 1 : 0.88
    const rows: Row[] = [
      { y: 0, heel: -0.38, toe: 1.42, wide: 0.52 },
      { y: 0.3 * top, heel: -0.4, toe: 1.43, wide: 0.54 },
      { y: 0.55 * top, heel: -0.39, toe: 1.32, wide: 0.52 },
      { y: 0.78 * top, heel: -0.37, toe: 1.02, wide: 0.47 },
      { y: 0.93 * top, heel: -0.34, toe: 0.66, wide: 0.41 },
      { y: top, heel: -0.3, toe: 0.42, wide: 0.34 },
    ].map((row) => ({ ...row, heel: row.heel * out, toe: row.toe * out, wide: row.wide * out }))
    loft(cut, rows.map(ring), { color: sandals ? skin : color, hang, segments: 22, start: true, end: true })
    if (shoes && s.sole > 0) {
      const sole = rgb(shoes.soleColor ?? usual.soleColor)
      const slab = [floor, floor + 0.15 * s.sole, 0.004].map((y, i) =>
        ring({ y, heel: -0.4, toe: 1.45, wide: i ? 0.57 : 0.55 }),
      )
      loft(cut, slab, { color: sole, hang, segments: 22, start: true, end: true })
    }
    if (sandals) {
      for (const [from, to] of [
        [0.72, 1.06],
        [-0.12, 0.14],
      ] as const)
        strapOn(cut, rows, ring, [from, to], floor, color, hang)
    }
    const shaft = shoes?.kind === 'boots' ? (shoes.shaft ?? USUAL.boots.shaft) : 0
    // A boot without a shaft ends at the ankle, as the foot itself does.
    if (shaft > 0) {
      const up = lerp(1, 0.56, shaft)
      const thick = (t: number) => s.leg * lerp(0.98, 0.76, t)
      tubeOn(cut, bones, legOf(side), { from: up, to: 1, thick, color })
    }
  }
}

/** A band over a foot: the foot's own outline between two places along it, a little further out. */
function strapOn(
  cut: Cut,
  rows: readonly Row[],
  ring: (row: Row) => Ring,
  [from, to]: readonly [number, number],
  floor: number,
  color: Rgb,
  hang: (at: Vec3) => Hang,
): void {
  const rings = rows.map(ring)
  /** Half of the width and the height of the foot at a place along it, as an arch. */
  const arch = (z: number): Ring => {
    const over = rings.flatMap((one, i) => {
      const row = rows[i]!
      const t = (z - (row.heel + row.toe) / 2) / ((row.toe - row.heel) / 2)
      return Math.abs(t) < 1 ? [{ y: one.at[1], x: one.u[0] * Math.sqrt(1 - t * t), at: one.at }] : []
    })
    const high = Math.max(...over.map(({ y }) => y))
    const wide = Math.max(...over.map(({ x }) => x))
    const foot = ring({ y: 0, heel: z, toe: z, wide: 0 })
    // Around the foot and a little under it, but never under the floor a thin sole stands on.
    const [low, top] = [Math.max(-0.1 * high, 0.5 * floor), 1.1 * high]
    return {
      at: [foot.at[0], (top + low) / 2, foot.at[2]],
      ...{ u: [wide * 1.07, 0, 0], v: [0, (top - low) / 2, 0], square: 0.1 },
    }
  }
  loft(cut, [arch(from), arch((from + to) / 2), arch(to)], { color, hang, segments: 20, start: true, end: true })
}
