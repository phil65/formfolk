/**
 * The puppet as a look: a person and their dice in, a figure as plain data out. A large round head on a small body, a face
 * of a few flat pieces, plain colours.
 */
import type { PersonDice } from '../draft/dice.js'
import { around, blend, clamp, lerp, rounded, sampled, smooth } from '../draft/tools.js'
import type { Curve, Draft, FaceDraft, Form, PartDraft } from '../draft/types.js'
import { rgb } from '../figure/colors.js'
import { USUAL } from '../person/shapes.js'
import type { Bottom, Color, Dress, Garment, Neck, Person, Shoes, Top } from '../person/types.js'
import { hairOf, wearOf } from '../person/usual.js'
import { hairPart } from './hair.js'
import { fieldOf, type Sizes, sizesOf } from './sizes.js'

/** Id of this look in `Figure.model`: its forms come from here and not from a body file. */
export const PUPPET = 'puppet-1'

const isTop = (garment: Garment): garment is Top => ['shirt', 'sweater', 'jacket', 'coat'].includes(garment.kind)
const isDress = (garment: Garment): garment is Dress => garment.kind === 'dress'
const isBottom = (garment: Garment): garment is Bottom => garment.kind === 'trousers' || garment.kind === 'skirt'
const isShoes = (garment: Garment): garment is Shoes =>
  garment.kind === 'shoes' || garment.kind === 'boots' || garment.kind === 'sandals'

const shade = (skin: Color, by: number) => blend(skin, '#5a2f2a', by)
const darker = (color: Color, by: number) => blend(color, '#140e12', by)
const lighter = (color: Color, by: number) => blend(color, '#ffffff', by)
const ARM = ['left_arm', 'left_elbow', 'left_hand'] as const
const LEG = ['left_leg', 'left_knee', 'left_foot'] as const

// ── The face ────────────────────────────────────────────────────────────────

/** Lips, dark enough to be read from across a stage: about as light as the skin they get darker. */
export function lipsOf(person: Person, skin: Color): Color {
  const said = person.face?.mouth?.color ?? blend(skin, '#7c2430', 0.85)
  const [light, own] = [said, skin].map((color) => {
    const [r, g, b] = rgb(color)
    return 0.3 * r + 0.6 * g + 0.1 * b
  }) as [number, number]
  return blend(said, '#3d1219', 0.7 * (1 - smooth(Math.abs(light - own), 20, 60)))
}

function faceOf(person: Person, dice: PersonDice, skin: Color): FaceDraft {
  const field = fieldOf(person, dice)
  const { eyes = {}, brows = {} } = person.face ?? {}
  const size = (1 + 0.5 * ((person.style?.eyes ?? 1) - 1)) * (1 + 0.07 * field('eyes', 'size'))
  const [wide, tall, tilt] = [0.185 * size, 0.225 * size, 0.05 * field('eyes', 'tilt')]
  const x = Math.max(wide + 0.02, 0.27 * (1 + 0.5 * (size - 1)) + 0.025 * field('eyes', 'apart'))
  const long = 0.26 * (1 + 0.14 * field('nose', 'length'))
  return {
    eyes: {
      ...{ at: [x, 0.04], size: [2 * wide, 2 * tall], tilt },
      ...{ color: '#15120f', white: '#fbf8f1', rim: shade(skin, 0.2), iris: eyes.color ?? USUAL.eyes },
      ...{ lids: shade(skin, 0.12), lash: '#2a1d18' },
    },
    brows: {
      at: [1.04 * x, 0.04 + 1.1 * tall + 0.09 + 0.022 * field('brows', 'height')],
      size: [0.38, 0.068 * (1 + 0.22 * field('brows', 'thick'))],
      ...{ tilt: 0.6 * tilt, color: brows.color ?? hairOf(person).color ?? USUAL.hair.color },
    },
    nose: {
      ...{ y: 0.02 - long / 2, long, wide: 0.17 * (1 + 0.14 * field('nose', 'width')) },
      ...{ deep: 0.26 * (1 + 0.18 * field('nose', 'depth')), color: shade(skin, 0.13) },
    },
    mouth: {
      ...{ y: -0.5 + 0.03 * field('jaw', 'height'), wide: 0.54 * (1 + 0.09 * field('mouth', 'width')) },
      ...{ lips: 0.027 * (1 + 0.28 * field('mouth', 'full')), color: lipsOf(person, skin) },
      ...{ inside: '#3d1219', teeth: '#fbf8f1', tongue: '#d4676a' },
    },
  }
}

/** Ears, and cheeks that rise with a smile. */
function onHead(person: Person, dice: PersonDice, s: Sizes, skin: Color): Form[] {
  const ear = s.head.tall * (1 + 0.12 * fieldOf(person, dice)('ears', 'size'))
  const side = { kind: 'ball', base: { turn: 94.57, high: -0.0992 }, both: true } as const
  const ears: Form[] = [
    { ...side, color: skin, size: [0.097 * ear, 0.36 * ear, 0.268 * ear], turn: [0, 5.55, 0], sides: 12 },
    {
      ...{ ...side, color: shade(skin, 0.22), size: [0.07 * ear, 0.22 * ear, 0.14 * ear], sides: 10 },
      at: [0.03 * ear, 0, 0.035 * ear],
    },
  ]
  const blush = person.skin?.blush ?? USUAL.skin.blush
  if (blush < 0.05) return ears
  const [r, g, b] = rgb(skin)
  // Red under the skin, less of it seen through dark skin.
  const red = blend(skin, '#d0605c', 0.35 + (0.3 * (r + g + b)) / 765)
  return [
    ...ears,
    {
      ...{ kind: 'flat', lies: 'face', both: true, at: [0.56, -0.33], size: [0.26, 0.21] },
      ...{ color: blend(skin, red, 0.25 + 0.6 * blush), moves: { cheek_raiser_l: { by: [0, 0.05, 0] } } },
    },
  ]
}

// ── The body ────────────────────────────────────────────────────────────────

/** Bare arms with a mitten each: it closes with the index finger, so a fist is a fist and a pointing hand is flat. */
function armsOf({ arm, hand }: Sizes, color: Color): Form[] {
  const mitten = Array.from({ length: 10 }, (_, i) => {
    const [c, s] = around((0.5 * clamp(i, 0.03, 8.97)) / 9)
    const wide = s * (1 - 0.12 * c) * hand
    return { at: [0, (1.15 * c - 0.95) * hand, 0] as const, wide: 1.04 * wide, deep: 1.64 * wide }
  })
  const stops = [
    [-1.45 * hand, 'left_hand_index_2'],
    [-1.15 * hand, 'left_hand_index_1'],
    [-hand, 'left_hand_index_1'],
    [-0.65 * hand, 'left_hand'],
  ] as const
  const onHand = { base: 'left_hand', both: true, color } as const
  return [
    { kind: 'tube', joints: ARM, thick: between(2 * arm.thick, 1.44 * arm.thick), both: true, color },
    { kind: 'rings', ...onHand, rings: mitten, square: 0.04, sides: 16, on: { axis: 'y', stops } },
    {
      ...{ kind: 'ball', ...onHand, on: 'left_hand_thumb_1', at: [0, -0.78 * hand, 0.74 * hand], sides: 12 },
      // Forward and a little down.
      ...{ size: [0.704 * hand, 0.363 * hand, 1.04 * hand], turn: [42.3, 17, -17.9] },
    },
  ]
}

/** A curve from the root of a limb to its end. */
const between = (root: number, end: number): Curve => [
  [0, root],
  [1, end],
]

/** Rows of a foot from the floor up: how high, from where to where along it (1: the joint of the toes), how wide. */
const FOOT = [
  [0, -0.38, 1.42, 0.52],
  [0.3, -0.4, 1.43, 0.54],
  [0.55, -0.39, 1.32, 0.52],
  [0.78, -0.37, 1.02, 0.47],
  [0.93, -0.34, 0.66, 0.41],
  [1, -0.3, 0.42, 0.34],
] as const

/** Feet or shoes: a heel and a tip where an actor rolls a foot. */
function feetOf(s: Sizes, skin: Color, shoes: Shoes | undefined): Form[] {
  const usual = USUAL[shoes?.kind ?? 'shoes']
  const color = shoes ? (shoes.color ?? usual.color) : skin
  const sandals = shoes?.kind === 'sandals'
  const out = shoes && !sandals ? 1 : 0.88
  const x = s.legAt + 0.06 * s.foot
  const top = 1.15 * s.ankle
  const stops = [
    [0.86 * s.foot, 'left_foot'],
    [1.14 * s.foot, 'left_toe_base'],
  ] as const
  const foot = { kind: 'rings', both: true, on: { axis: 'z', stops } } as const
  const ring = (y: number, heel: number, toe: number, wide: number) => ({
    ...{ at: [x, y, ((heel + toe) / 2) * s.foot] as const, wide: 2 * wide * s.foot, deep: (toe - heel) * s.foot },
  })
  const rows = FOOT.map(([y, heel, toe, wide]) => ring(y * top, heel * out, toe * out, wide * out))
  const forms: Form[] = [{ ...foot, color: sandals ? skin : color, rings: rows, square: 0.05, sides: 22 }]
  if (shoes && s.sole > 0) {
    const slab = [
      [-s.sole, 0.55],
      [-0.85 * s.sole, 0.57],
      [0.004, 0.57],
    ] as const
    const rings = slab.map(([y, wide]) => ring(y, -0.4, 1.45, wide))
    forms.push({ ...foot, color: shoes.soleColor ?? usual.soleColor, rings, square: 0.05, sides: 22 })
  }
  if (sandals) {
    /** The outline of the foot across a place along it, as an arch around it, never under the floor of a thin sole. */
    const arch = (z: number) => {
      const over = rows.flatMap(({ at, wide, deep }) => {
        const t = (2 * (z * s.foot - at[2])) / deep
        return Math.abs(t) < 1 ? [{ y: at[1], wide: wide * Math.sqrt(1 - t * t) }] : []
      })
      const high = 1.1 * Math.max(...over.map(({ y }) => y))
      const low = Math.max(-high / 11, -0.5 * s.sole)
      const wide = 1.07 * Math.max(...over.map((row) => row.wide))
      return { at: [x, (high + low) / 2, z * s.foot] as const, wide, deep: high - low, tip: 90 }
    }
    for (const [from, to] of [
      [0.72, 1.06],
      [-0.12, 0.14],
    ] as const) {
      forms.push({ ...foot, color, rings: [from, (from + to) / 2, to].map(arch), square: 0.1 })
    }
  }
  // A boot without a shaft ends at the ankle, as the foot itself does.
  const shaft = shoes?.kind === 'boots' ? (shoes.shaft ?? USUAL.boots.shaft) : 0
  if (shaft > 0) {
    const thick = between(1.96 * s.leg, 1.52 * s.leg)
    forms.push({ kind: 'tube', joints: LEG, from: lerp(1, 0.56, shaft), thick, both: true, color })
  }
  return forms
}

// ── What is worn ────────────────────────────────────────────────────────────

/** How far off the trunk a layer lies: 0 trousers and skirts, then the tops from the inside out. */
const layerOut = (s: Sizes, layer: number) => (0.003 + 0.007 * layer) * s.height

/** Profile of an underlying skirt or dress so an outer puppet coat/jacket clears its flare cleanly. */
interface SkirtProfile {
  waist: number
  low: number
  waistOut: number
  lowOut: number
}

function skirtProfileAt(profile: SkirtProfile, y: number): number {
  const t = clamp((profile.waist - y) / Math.max(1e-4, profile.waist - profile.low), 0, 1)
  return lerp(profile.waistOut, profile.lowOut, t)
}

function bottomOf(s: Sizes, garment: Bottom): { forms: Form[]; skirt?: SkirtProfile } {
  const { height, leg } = s
  const usual = USUAL[garment.kind]
  const color = garment.color ?? usual.color
  const { fit = USUAL.fit, flare = usual.flare, length = usual.length } = garment
  const out = layerOut(s, 0)
  if (garment.kind === 'skirt') {
    const [low, high] = [lerp(s.hip - 0.02 * height, s.ankle, length), lerp(s.hip, s.waist, 0.75)]
    const wider = (0.02 + 0.1 * flare + 0.02 * fit) * height
    const cone = [
      [low, out + wider],
      [high, out],
    ] as const
    return {
      forms: [{ kind: 'cloth', from: high, to: low, out: cone, color }],
      skirt: { waist: high, low, waistOut: out, lowOut: out + wider },
    }
  }
  const wide = 0.98 + 0.12 * fit
  const thick = sampled(0, 1, 10, (t) => {
    return 2 * (leg * wide * lerp(1, 0.86 + 0.1 * fit, t) + 0.03 * flare * height * t * t)
  })
  return {
    forms: [
      { kind: 'cloth', from: s.waist, to: s.crotch, out, closed: true, color },
      { kind: 'tube', joints: LEG, to: Math.min(1, lerp(0.12, 1.04, length)), thick, both: true, color },
    ],
  }
}

/** How far the hem of a top is down: 0 at the ribs, 0.5 at the hips, 1 at the middle of the thighs. */
function hemOf(s: Sizes, length: number): number {
  const ribs = lerp(s.waist, s.shoulder, 0.3)
  const thigh = lerp(s.hip, (s.hip + s.ankle) / 2, 0.7)
  return length < 0.5 ? lerp(ribs, s.hip, length * 2) : lerp(s.hip, thigh, length * 2 - 1)
}

/** `layer`: 0 the innermost top. */
function topOf(s: Sizes, top: Top, layer: number, underSkirt?: SkirtProfile): Form[] {
  const h = s.height
  const usual = USUAL[top.kind]
  const { color = usual.color, fit = USUAL.fit, neck = usual.neck, sleeves = usual.sleeves } = top
  const coat = top.kind === 'coat'
  const low = coat
    ? lerp(s.hip - 0.02 * h, s.ankle + 0.05 * h, top.length ?? usual.length)
    : hemOf(s, top.length ?? usual.length)
  const base = layerOut(s, layer + 1)
  const normalLow = base + (0.002 + 0.022 * fit + (coat ? 0.015 : 0)) * h
  const clearSkirt = underSkirt !== undefined && low < underSkirt.waist
  /** Loose cloth stands off more towards its hem, and clears any flared skirt or dress underneath. */
  const out = (more = 0): Curve => {
    if (!clearSkirt) {
      return {
        eased: [
          [low, normalLow + more],
          [s.shoulder, base + more],
        ],
      }
    }
    const overSkirt = 0.011 * h
    const midY = (low + underSkirt.waist) / 2
    const waistNormal = lerp(normalLow, base, clamp((underSkirt.waist - low) / Math.max(1e-4, s.shoulder - low), 0, 1))
    const midNormal = lerp(normalLow, base, clamp((midY - low) / Math.max(1e-4, s.shoulder - low), 0, 1))
    const lowOut = Math.max(normalLow, skirtProfileAt(underSkirt, low) + overSkirt) + more
    const midOut = Math.max(midNormal, skirtProfileAt(underSkirt, midY) + overSkirt) + more
    const waistOut = Math.max(waistNormal, underSkirt.waistOut + overSkirt) + more
    // Linear segments below the waist match the linear skirt cone so the coat never dips inside at the lap.
    return [
      [low, lowOut],
      [midY, midOut],
      [underSkirt.waist, waistOut],
      [s.shoulder, base + more],
    ] as const
  }
  const open = (top.kind === 'jacket' || coat) && top.open === true
  const on = coat ? 'cloth' : 'tail'
  const forms: Form[] = [
    { kind: 'cloth', from: s.shoulder, to: low, out: out(), ...(open && { gap: 46.8 }), on, color },
    ...neckOf(s, neck, color, out(), open),
  ]
  // The band at the hem and at the cuffs, darker, as if cut from another sheet.
  if (!open && top.kind !== 'shirt') {
    forms.push({
      kind: 'cloth',
      from: low + 0.018 * h,
      to: low,
      out: out(0.003 * h),
      on,
      color: darker(color, 0.16),
    })
  }
  if (!open && (top.kind === 'jacket' || coat)) {
    const [first, last] = [s.shoulder - 0.085 * h, Math.max(low, s.hip)]
    for (const t of coat ? [0.05, 0.35, 0.65, 0.95] : [0.05, 0.42, 0.79]) {
      forms.push({
        ...{ kind: 'flat', lies: 'trunk', at: [0, lerp(first, last, t)], size: [0.019 * h, 0.019 * h], out: out() },
        ...{ over: 0.004 * h, color: darker(color, 0.45) },
      })
    }
  }
  // An outer sleeve is a little shorter: the cuff of the one under it shows.
  const to = lerp(0.14, 0.96, sleeves) - (layer > 0 ? 0.05 : 0)
  const thick = 2 * (s.arm.thick + (0.004 + 0.005 * layer) * h)
  const wider = thick + 2 * (0.006 + 0.012 * fit) * h
  forms.push({ kind: 'tube', joints: ARM, to, thick: between(thick, wider), both: true, color })
  if (top.kind !== 'shirt') {
    const cuff = between(thick + 0.005 * h, wider + 0.005 * h)
    forms.push({
      ...{ kind: 'tube', joints: ARM, from: to - 0.075, to: to + 0.004, thick: cuff, both: true },
      color: darker(color, 0.16),
    })
  }
  return forms
}

function dressOf(s: Sizes, dress: Dress, layer: number): { forms: Form[]; skirt: SkirtProfile } {
  const h = s.height
  const usual = USUAL.dress
  const {
    color = usual.color,
    fit = USUAL.fit,
    neck = usual.neck,
    sleeves = usual.sleeves,
    length = usual.length,
    flare = usual.flare,
    belt,
  } = dress
  const base = layerOut(s, layer + 1)
  const low = lerp(s.hip - 0.02 * h, s.ankle, length)
  const waist = lerp(s.hip, s.waist, 0.85)
  const waistOut = base + (0.002 + 0.015 * fit) * h
  const bodiceOut: Curve = {
    eased: [
      [waist, waistOut],
      [s.shoulder, base],
    ],
  }
  const wider = (0.02 + 0.1 * flare + 0.02 * fit) * h
  const lowOut = base + wider
  const skirtOut = [
    [low, lowOut],
    [waist, waistOut],
  ] as const
  const forms: Form[] = [
    { kind: 'cloth', from: s.shoulder, to: waist, out: bodiceOut, closed: true, color },
    { kind: 'cloth', from: waist, to: low, out: skirtOut, color },
    ...neckOf(s, neck, color, bodiceOut, false),
  ]
  if (belt) {
    forms.push({
      kind: 'cloth',
      from: waist + 0.018 * h,
      to: waist - 0.018 * h,
      out: base + (0.005 + 0.015 * fit) * h,
      closed: true,
      color: belt,
    })
  }
  const to = lerp(0.14, 0.96, sleeves)
  if (sleeves > 0.02) {
    const thick = 2 * (s.arm.thick + (0.004 + 0.005 * layer) * h)
    const widerArm = thick + 2 * (0.006 + 0.012 * fit) * h
    forms.push({ kind: 'tube', joints: ARM, to, thick: between(thick, widerArm), both: true, color })
  }
  return { forms, skirt: { waist, low, waistOut, lowOut } }
}

const DEEP_NECKS: readonly Neck[] = ['v', 'scoop', 'square']

function neckOf(s: Sizes, neck: Neck, color: Color, out: Curve, open: boolean): Form[] {
  const h = s.height
  const high = s.shoulder - 0.012 * h
  if (neck === 'collar') {
    // A leaf from the middle of the neck to the shoulder, its point down.
    const corners = [
      [0.003, 0.004],
      [0.07, 0.008],
      [0.076, -0.03],
      [0.034, -0.064],
    ].map(([x, y]) => [x! * h, high + y! * h] as const)
    const over = (open ? 0.007 : 0.005) * h
    return [{ kind: 'flat', lies: 'trunk', corners, out, over, both: true, color: lighter(color, 0.22) }]
  }
  if (DEEP_NECKS.includes(neck)) return []
  const roll = neck === 'roll'
  const boat = neck === 'boat'
  const tall = (roll ? 0.045 : boat ? 0.01 : 0.014) * h
  const base = high - (roll ? 0.012 : 0.006) * h
  const stops = Array.isArray(out) ? out : (out as { eased: readonly (readonly [number, number])[] }).eased
  const off = stops.at(-1)![1]
  const rings = [0, 0.2, 0.5, 0.8, 1].map((t) => {
    const wide = 2 * ((boat ? 0.095 : 0.082) * h * (0.9 + 0.4 * t * (1 - t)) + off)
    return { at: [0, base + tall * (t - 0.3), 0] as const, wide, deep: (boat ? 0.78 : 0.86) * wide }
  })
  return [{ kind: 'rings', rings, sides: 24, color: darker(color, roll ? 0.08 : 0.16) }]
}

/** The skin that a deep neck shows: a wedge on the innermost top. */
function wedgeOf(s: Sizes, color: Color): Form {
  const h = s.height
  const [high, base] = [s.shoulder - 0.008 * h, layerOut(s, 1)]
  const tip = [0, high - 0.1 * h] as const
  const eased = [
    [high - 0.3 * h, base + 0.03 * h],
    [high, base],
  ] as const
  return {
    ...{ kind: 'flat', lies: 'trunk', out: { eased }, over: 0.004 * h, color },
    corners: [[-0.062 * h, high], [0.062 * h, high], tip, tip],
  }
}

// ── The whole ───────────────────────────────────────────────────────────────

/** How thick a thigh is under its joint, with what is worn on it: what a puppet sits on. */
const thighUnder = ({ leg, height }: Sizes, bottom: Bottom | undefined) =>
  bottom?.kind === 'trousers'
    ? leg * (0.98 + 0.12 * (bottom.fit ?? USUAL.fit))
    : 0.86 * leg + (bottom ? 0.003 * height : 0)

export function puppetDraft(person: Person, dice: PersonDice): Draft {
  const s = sizesOf(person, dice)
  const skin = person.skin?.color ?? USUAL.skin.color
  const wear = wearOf(person)
  const [bottom, shoes] = [wear.find(isBottom), wear.find(isShoes)]
  const rawUpper = wear.filter((garment): garment is Top | Dress => isTop(garment) || isDress(garment))
  // Dresses go under jackets, sweaters and coats even if listed after them.
  const upper = [
    ...rawUpper.filter((g) => isDress(g) || g.kind === 'shirt'),
    ...rawUpper.filter((g) => !isDress(g) && g.kind !== 'shirt'),
  ]
  const firstNeck = upper[0]?.neck ?? (upper[0] ? USUAL[upper[0].kind].neck : undefined)
  const { wide, head, arm } = s
  const feet = feetOf(s, skin, shoes)
  const cloth = (garment: Garment, forms: Form[]): PartDraft => ({ name: garment.kind, material: 'cloth', forms })
  const legs: Form = { kind: 'tube', joints: LEG, thick: between(1.72 * s.leg, 1.12 * s.leg), both: true, color: skin }
  const hair = hairPart(person, dice, s)
  const bottomBuilt = bottom ? bottomOf(s, bottom) : undefined
  let underSkirt: SkirtProfile | undefined = bottomBuilt?.skirt
  const upperParts = upper.map((garment, layer) => {
    if (isDress(garment)) {
      const built = dressOf(s, garment, layer)
      underSkirt = built.skirt
      return cloth(garment, built.forms)
    }
    return cloth(garment, topOf(s, garment, layer, underSkirt))
  })
  return rounded<Draft>({
    ...{ id: PUPPET, height: s.height, sole: s.sole },
    bones: {
      ...{ hip: s.hip, hipWidth: 2 * s.legAt, shoulder: s.shoulder, ankle: s.ankle, foot: s.foot, hand: s.hand },
      ...{ shoulderWidth: 2 * wide.shoulder + 0.7 * arm.thick, arm: arm.long },
    },
    head: { wide: 2 * head.wide, tall: 2 * head.tall, deep: 2 * head.deep, cheeks: head.full, color: skin },
    face: faceOf(person, dice, skin),
    trunk: {
      wide: {
        eased: [
          [s.hip, 2 * wide.hip],
          [s.waist, 2 * wide.waist],
          [lerp(s.waist, s.shoulder, 0.55), 2 * wide.chest],
          [s.shoulder, 2 * wide.shoulder],
        ],
      },
      ...{ bottom: s.crotch, deep: 0.76, color: skin },
    },
    parts: [
      {
        ...{ name: 'skin', material: 'skin' },
        forms: [
          ...onHead(person, dice, s, skin),
          ...armsOf(s, skin),
          legs,
          ...(firstNeck && DEEP_NECKS.includes(firstNeck) ? [wedgeOf(s, skin)] : []),
          ...(shoes ? [] : feet),
        ],
      },
      ...(hair ? [hair] : []),
      ...(bottom && bottomBuilt ? [cloth(bottom, bottomBuilt.forms)] : []),
      ...upperParts,
      ...(shoes ? [{ name: shoes.kind, material: 'leather', forms: feet } as const] : []),
    ],
    measures: {
      ...{ shoulders: 2 * (wide.shoulder + arm.thick), upperArm: 2 * Math.PI * arm.thick, thigh: 2 * Math.PI * s.leg },
      seat: Math.max(thighUnder(s, bottom), s.hip - s.crotch),
    },
  })
}
