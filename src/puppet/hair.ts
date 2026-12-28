/** Hair as a few simple shapes: a cap cut out along a hairline, and what hangs or sits on it. */
import { mix, rgb } from '../figure/colors.js'
import { add, scaled, unit } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import { chance } from '../person/dice.js'
import { USUAL } from '../person/shapes.js'
import type { Hair, HairStyle, Person } from '../person/types.js'
import { hairOf } from '../person/usual.js'
import type { Head } from './head.js'
import type { Bones } from './joints.js'
import { around, ball, clamp, Cut, type Hang, lerp, loft, patch, type Ring, smooth, strip } from './mesh.js'

/** What a style says: lengths in halves of the head's height, angles as shares of a turn from the front (0 to 0.5). */
interface Cap {
  /** How low the hair comes at an angle: 1 the crown, -1 the chin. `side` above 0 is the person's left. */
  line: (away: number, side: number) => number
  thick: (away: number, side: number, y: number) => number
  /** Below this height it hangs straight down instead of following the head. */
  hangs?: number
}

/** Straight between points of an angle and a height. */
const along =
  (...points: (readonly [number, number])[]) =>
  (x: number): number => {
    const next = points.findIndex(([at]) => at >= x)
    if (next <= 0) return points[next === 0 ? 0 : points.length - 1]![1]
    const [a, b] = [points[next - 1]!, points[next]!]
    return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]))
  }

/** Points as of a paper edge: 0 between them, 1 at their tips. */
const teeth = (x: number, each: number) => 1 - Math.abs(((x / each) % 1) * 2 - 1)

function capOf(hair: Hair, style: HairStyle): Cap | undefined {
  const { length = USUAL.hair.length, volume = USUAL.hair.volume } = hair
  const full = 0.05 + 0.13 * volume
  // Where the parting is, as an angle to the person's left.
  const parted = { left: 0.055, middle: 0, right: -0.055 }[hair.part ?? USUAL.hair.part]
  /** Up at the parting, down to both sides of it. */
  const notch = (side: number, wide: number) => 1 - smooth(Math.abs(side - parted), 0, wide)
  const short = along(
    [0, 0.5],
    [0.13, 0.42],
    [0.17, 0.12],
    [0.205, -0.06],
    [0.225, 0.02],
    [0.3, -0.1],
    [0.36, -0.42],
    [0.5, -0.5],
  )
  if (style === 'bald') return undefined
  if (style === 'buzz') {
    const line = along([0, 0.6], [0.12, 0.54], [0.17, 0.22], [0.21, 0.02], [0.3, -0.05], [0.37, -0.38], [0.5, -0.44])
    return { line, thick: () => 0.016 + 0.03 * length }
  }
  if (style === 'crop') {
    return {
      line: (away) => short(away) - (away < 0.15 ? (0.05 + 0.13 * length) * teeth(away + 0.0275, 0.055) : 0),
      thick: (away, _, y) => full * lerp(0.45, 1.15, smooth(y, -0.3, 0.8)) + 0.02 * smooth(away, 0.3, 0),
    }
  }
  if (style === 'side') {
    // Everything goes over from the parting: low on the far side, high on the near one.
    const far = parted > 0 ? -1 : 1
    return {
      line: (away, side) =>
        away < 0.17 ? lerp(0.68, 0.36, smooth(side * far, -0.07, 0.13)) - 0.12 * smooth(away, 0.13, 0.17) : short(away),
      thick: (away, side, y) =>
        full * lerp(0.4, 1.1 + 0.5 * smooth(side * far, -0.1, 0.12) * smooth(away, 0.3, 0.1), smooth(y, -0.2, 0.7)),
    }
  }
  if (style === 'bob') {
    const low = lerp(-0.42, -0.98, length)
    return {
      line: (away, side) => {
        const fringe = 0.44 - 0.03 * teeth(away, 0.04) + 0.3 * notch(side, 0.045)
        return away < 0.125 ? fringe : lerp(fringe, low, smooth(away, 0.125, 0.15))
      },
      thick: (_, __, y) => full * lerp(1.25, 1, smooth(y, -0.6, 0.6)),
      hangs: 0.05,
    }
  }
  if (style === 'long') {
    const low = lerp(-1.25, -2.7, length)
    return {
      line: (away, side) => {
        const fringe = lerp(0.62, 0.3, smooth(away, 0, 0.12)) + 0.16 * notch(side, 0.03)
        const sides = lerp(-0.92, low, smooth(away, 0.24, 0.34))
        return away < 0.12 ? fringe : lerp(fringe, sides, smooth(away, 0.12, 0.155))
      },
      thick: (_, __, y) => full * lerp(0.9, 1, smooth(y, -0.6, 0.6)),
      hangs: -0.05,
    }
  }
  const back = along(
    [0, 0.62],
    [0.1, 0.55],
    [0.17, 0.25],
    [0.2, 0.04],
    [0.225, 0.02],
    [0.3, -0.05],
    [0.37, -0.35],
    [0.5, -0.42],
  )
  if (style === 'curls') return { line: back, thick: () => 0.05 + 0.08 * volume }
  return { line: back, thick: (_, __, y) => full * lerp(0.45, 0.8, smooth(y, -0.3, 0.8)) }
}

/** A direction from the middle of the head: a share of a turn to the left of the front, and how high (-1 to 1). */
function wayTo(turn: number, y: number): Vec3 {
  const [c, s] = around(turn)
  const flat = Math.sqrt(Math.max(0, 1 - y * y))
  return [s * flat, y, c * flat]
}

function capOn(
  cut: Cut,
  head: Head,
  cap: Cap,
  color: readonly [number, number, number],
  hang: (at: Vec3) => Hang,
): void {
  const { y: middle, tall } = head.sizes
  const columns = 88
  const rows = 14
  const flat = strip(columns, rows)
  // Around the head from its back over the left, the front and the right: the seam is behind.
  const points = flat.points.map(([, v], i) => [0.5 - (i % (columns + 1)) / columns, v] as const)
  patch(
    cut,
    { ...flat, points },
    (u, v, over) => {
      const side = -u
      const away = Math.abs(side)
      const low = cap.line(away, side)
      const y = Math.max(low, 1 - (1 - low) * v * v)
      const held = cap.hangs === undefined ? y : Math.max(y, cap.hangs)
      const way = wayTo(side, clamp(held, -0.98, 1))
      const at = add(head.at(way), scaled(head.out(way), (over < 0 ? 0.004 : cap.thick(away, side, y)) * tall))
      if (held === y) return at
      // What hangs goes in towards the neck below the chin: past the shoulders, not through the arms.
      const near = 1 - 0.53 * smooth(-y, 0.75, 1.3) - (over < 0 ? 0.08 : 0)
      return [at[0] * near, middle + (y + 0.02) * tall, at[2] * lerp(near, 1, 0.6)]
    },
    { color, hang, over: 1, down: -1 },
  )
}

/** Balls of hair over the cap, more or less evenly spread, each a little different. */
function curlsOn(cut: Cut, head: Head, cap: Cap, person: Person, hang: Hang): void {
  const { volume = USUAL.hair.volume, length = USUAL.hair.length } = hairOf(person)
  const { tall } = head.sizes
  const color = colorOf(person)
  const seed = person.seed ?? 0
  const many = 46
  const size = (0.19 + 0.08 * volume + 0.05 * length) * tall
  for (let i = 0; i < many; i++) {
    const y = 1 - (1.5 * (i + 0.3)) / many
    const turn = i * 0.381966
    const side = turn - Math.round(turn)
    if (y < cap.line(Math.abs(side), side) + 0.1) continue
    const way = wayTo(side, y)
    const own = size * (0.85 + 0.3 * chance(seed, 'puppet', 'curl', i))
    const at = add(head.at(way), scaled(head.out(way), 0.3 * own))
    const tone = mix(color, [0, 0, 0], 0.1 * chance(seed, 'puppet', 'tone', i))
    ball(
      cut,
      at,
      [
        [own, 0, 0],
        [0, 0, own],
        [0, own, 0],
      ],
      tone,
      hang,
      12,
    )
  }
}

const colorOf = (person: Person) => rgb(hairOf(person).color ?? USUAL.hair.color)

/** A tail from the back of the head, bound with a band. */
function tailOn(cut: Cut, head: Head, person: Person, hang: Hang): void {
  const { volume = USUAL.hair.volume, length = USUAL.hair.length } = hairOf(person)
  const { tall } = head.sizes
  const color = colorOf(person)
  const root = head.at(unit([0, 0.5, -0.85]))
  const long = lerp(0.9, 2.1, length) * tall
  const wide = (0.21 + 0.16 * volume) * tall
  const rings = Array.from({ length: 12 }, (_, i): Ring => {
    const t = i / 11
    const [out, down] = [0.34 * tall * Math.sqrt(1 - (1 - t) * (1 - t)), long * t * t]
    const round = Math.sqrt(clamp(1 - ((t - 0.42) / 0.6) ** 2, 0.02))
    // Its slices tip from upright at the band to level where it hangs.
    const [c, s] = around(0.25 * smooth(t, 0, 0.45))
    return {
      at: add(root, [0, 0.06 * tall - down, -out]),
      ...{ u: [wide * round, 0, 0], v: scaled([0, c, -s], 0.72 * wide * round), square: 0.03 },
    }
  })
  loft(cut, rings, { color, hang: () => hang, segments: 18, start: true, end: true })
  const band = add(root, [0, 0.055 * tall, -0.045 * tall])
  ball(
    cut,
    band,
    [
      [0.19 * tall, 0, 0],
      [0, 0.17 * tall, 0],
      [0, 0, 0.07 * tall],
    ],
    mix(color, [255, 255, 255], 0.35),
    hang,
    14,
  )
}

export function hairOn(head: Head, bones: Bones, person: Person): Cut {
  const cut = new Cut('hair', { kind: 'hair', roughness: 0.9, doubleSided: true })
  const hair = hairOf(person)
  const style = hair.style ?? USUAL.hair.style
  const cap = capOf(hair, style)
  if (!cap) return cut
  const color = colorOf(person)
  const { y: middle, tall } = head.sizes
  const own: Hang = [[bones.bone('head'), 1]]
  // Below the chin long hair goes over to the back it lies on.
  const hang = (at: Vec3): Hang => {
    const back = 0.75 * smooth((middle - at[1]) / tall, 0.9, 1.9)
    return back === 0 ? own : [...own.map(([bone]) => [bone, 1 - back] as const), [bones.bone('spine_3'), back]]
  }
  capOn(cut, head, cap, color, hang)
  if (style === 'curls') curlsOn(cut, head, cap, person, own)
  if (style === 'ponytail') tailOn(cut, head, person, own)
  if (style === 'bun') {
    const size = (0.24 + 0.14 * (hair.volume ?? USUAL.hair.volume)) * tall
    const at = add(head.at(unit([0, 0.86, -0.5])), scaled(unit([0, 0.86, -0.5]), 0.55 * size))
    ball(
      cut,
      at,
      [
        [size, 0, 0],
        [0, 0, size],
        [0, 0.86 * size, 0],
      ],
      color,
      own,
      18,
    )
  }
  return cut
}
