/** Hair as a cap cut along a hairline, and what hangs or sits on it. Heights go from 1, the crown, to -1, the chin. */
import type { PersonDice } from '../draft/dice.js'
import { blend, clamp, lerp, sampled, smooth, valueAt } from '../draft/tools.js'
import type { CapForm, CurvePoints, Form, PartDraft } from '../draft/types.js'
import { USUAL } from '../person/shapes.js'
import type { Color, Hair, HairStyle, Person } from '../person/types.js'
import { hairOf } from '../person/usual.js'
import type { Sizes } from './sizes.js'

type Cut = Pick<CapForm, 'line' | 'thick' | 'hangs'>

/** Points as of a paper edge: 0 between them, 1 at their tips. */
const teeth = (x: number, each: number) => 1 - Math.abs(((x / each) % 1) * 2 - 1)
/** A line that is the same on both sides, or one all around; a point for every edge that the cap has there. */
const both = (line: (away: number) => number) => sampled(0, 180, 44, line)
const around = (line: (turn: number) => number) => sampled(-180, 180, 88, line)

const SHORT: CurvePoints = [
  [0, 0.5],
  [46.8, 0.42],
  [61.2, 0.12],
  [73.8, -0.06],
  [81, 0.02],
  [108, -0.1],
  [129.6, -0.42],
  [180, -0.5],
]
const SHORN: CurvePoints = [
  [0, 0.6],
  [43.2, 0.54],
  [61.2, 0.22],
  [75.6, 0.02],
  [108, -0.05],
  [133.2, -0.38],
  [180, -0.44],
]
const BACK: CurvePoints = [
  [0, 0.62],
  [36, 0.55],
  [61.2, 0.25],
  [72, 0.04],
  [81, 0.02],
  [108, -0.05],
  [133.2, -0.35],
  [180, -0.42],
]

function cutOf(style: HairStyle, { length, volume, part }: Required<Omit<Hair, 'style' | 'color'>>): Cut {
  const full = 0.05 + 0.13 * volume
  // Where the parting is, in degrees to the person's left.
  const parted = { left: 19.8, middle: 0, right: -19.8 }[part]
  /** Up at the parting, down to both sides of it. */
  const notch = (turn: number, wide: number) => 1 - smooth(Math.abs(turn - parted), 0, wide)
  if (style === 'buzz') return { line: SHORN, thick: 0.016 + 0.03 * length }
  if (style === 'curls') return { line: BACK, thick: 0.05 + 0.08 * volume }
  if (style === 'crop') {
    const fringe = (away: number) => (away < 54 ? (0.05 + 0.13 * length) * teeth(away + 9.9, 19.8) : 0)
    /** Thicker over the forehead. */
    const row = (thick: number) => ({
      eased: [
        [0, thick + 0.02],
        [108, thick],
      ] as const,
    })
    const thick = [
      [-0.3, row(0.45 * full)],
      [0.8, row(1.15 * full)],
    ] as const
    return { line: both((away) => valueAt(SHORT, away) - fringe(away)), thick }
  }
  if (style === 'side') {
    // Everything goes over from the parting: low on the far side, high on the near one.
    const far = parted > 0 ? -1 : 1
    const line = around((turn) => {
      const away = Math.abs(turn)
      if (away >= 61.2) return valueAt(SHORT, away)
      return lerp(0.68, 0.36, smooth(turn * far, -25.2, 46.8)) - 0.12 * smooth(away, 46.8, 61.2)
    })
    const top = around((turn) => {
      return full * (1.1 + 0.5 * smooth(turn * far, -36, 43.2) * smooth(Math.abs(turn), 108, 36))
    })
    return {
      line,
      thick: [
        [-0.2, 0.4 * full],
        [0.7, top],
      ],
    }
  }
  if (style === 'bob') {
    const low = lerp(-0.42, -0.98, length)
    const line = around((turn) => {
      const away = Math.abs(turn)
      const fringe = 0.44 - 0.03 * teeth(away, 14.4) + 0.3 * notch(turn, 16.2)
      return lerp(fringe, low, smooth(away, 45, 54))
    })
    return {
      line,
      thick: [
        [-0.6, 1.25 * full],
        [0.6, full],
      ],
      hangs: 0.05,
    }
  }
  if (style === 'long') {
    const low = lerp(-1.25, -2.7, length)
    const line = around((turn) => {
      const away = Math.abs(turn)
      const fringe = lerp(0.62, 0.3, smooth(away, 0, 43.2)) + 0.16 * notch(turn, 10.8)
      const sides = lerp(-0.92, low, smooth(away, 86.4, 122.4))
      return lerp(fringe, sides, smooth(away, 43.2, 55.8))
    })
    return {
      line,
      thick: [
        [-0.6, 0.9 * full],
        [0.6, full],
      ],
      hangs: -0.05,
    }
  }
  return {
    line: BACK,
    thick: [
      [-0.3, 0.45 * full],
      [0.8, 0.8 * full],
    ],
  }
}

/** Balls of hair over the cap, more or less evenly spread, each a little different. */
function curlsOf(
  dice: PersonDice,
  tall: number,
  color: Color,
  { length, volume }: Required<Pick<Hair, 'length' | 'volume'>>,
): Form[] {
  const many = 46
  return Array.from({ length: many }, (_, i): Form[] => {
    const high = 1 - (1.5 * (i + 0.3)) / many
    const turns = i * 0.381966
    const turn = 360 * (turns - Math.round(turns))
    if (high < valueAt(BACK, Math.abs(turn)) + 0.1) return []
    const size = 2 * (0.19 + 0.08 * volume + 0.05 * length) * tall * (0.85 + 0.3 * dice.chance('curl', i))
    const tone = blend(color, '#000000', 0.1 * dice.chance('tone', i))
    return [{ kind: 'ball', base: { turn, high, over: 0.15 * size }, size: [size, size, size], sides: 12, color: tone }]
  }).flat()
}

/** A tail from the back of the head, bound with a band. */
function tailOf(tall: number, color: Color, { length, volume }: Required<Pick<Hair, 'length' | 'volume'>>): Form[] {
  const base = { turn: 180, high: 0.507 }
  const [long, wide] = [lerp(0.9, 2.1, length) * tall, 2 * (0.21 + 0.16 * volume) * tall]
  const rings = Array.from({ length: 12 }, (_, i) => {
    const t = i / 11
    const [out, down] = [0.34 * tall * Math.sqrt(1 - (1 - t) * (1 - t)), long * t * t]
    const round = wide * Math.sqrt(clamp(1 - ((t - 0.42) / 0.6) ** 2, 0.02))
    // Its slices tip from upright at the band to level where it hangs.
    const tip = 90 * (smooth(t, 0, 0.45) - 1)
    return { at: [0, 0.06 * tall - down, -out] as const, wide: round, deep: 0.72 * round, tip }
  })
  return [
    { kind: 'rings', base, rings, square: 0.03, sides: 18, color },
    {
      ...{ kind: 'ball', base, at: [0, 0.055 * tall, -0.045 * tall], size: [0.38 * tall, 0.34 * tall, 0.14 * tall] },
      color: blend(color, '#ffffff', 0.35),
    },
  ]
}

export function hairPart(person: Person, dice: PersonDice, { head: { y, tall } }: Sizes): PartDraft | undefined {
  const { style, length, volume, part, color } = { ...USUAL.hair, ...said(hairOf(person)) }
  if (style === 'bald') return undefined
  // Below the chin long hair goes over to the back it lies on.
  const stops = [
    [y - 1.9 * tall, { head: 0.25, spine_3: 0.75 }],
    [y - 0.9 * tall, 'head'],
  ] as const
  const forms: Form[] = [{ kind: 'cap', color, ...cutOf(style, { length, volume, part }), on: { axis: 'y', stops } }]
  if (style === 'curls') forms.push(...curlsOf(dice, tall, color, { length, volume }))
  if (style === 'ponytail') forms.push(...tailOf(tall, color, { length, volume }))
  if (style === 'bun') {
    const size = 2 * (0.24 + 0.14 * volume) * tall
    const over = { base: { turn: 180, high: 0.864 }, at: [0, 0.238 * size, -0.138 * size] } as const
    forms.push({ kind: 'ball', ...over, size: [size, 0.86 * size, size], sides: 18, color })
  }
  return { name: 'hair', material: 'hair', forms }
}

/** Without the fields that are there and undefined. */
const said = (hair: Hair): Hair =>
  Object.fromEntries(Object.entries(hair).filter(([, value]) => value !== undefined)) as Hair
