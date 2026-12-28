/** What a person's measures and fields come to on a puppet's body: every length the shapes are made with. */
import { rgb, type Rgb } from '../figure/colors.js'
import type { MeasureName } from '../figure/types.js'
import { normal } from '../person/dice.js'
import { sortOf, USUAL } from '../person/shapes.js'
import type { Build, Person, Shoes } from '../person/types.js'
import { seedOf, wearOf } from '../person/usual.js'
import { clamp } from './mesh.js'

/** What an average adult measures against the height, and how a woman's and a man's body lean from that. */
const USUAL_SHARES = {
  ...{ chest: 0.6, waist: 0.5, hip: 0.61, shoulders: 0.266, upperArm: 0.17, thigh: 0.35, inseam: 0.45, arm: 0.298 },
}
type Shown = keyof typeof USUAL_SHARES
const SHOWN = Object.keys(USUAL_SHARES) as Shown[]
/** The measures a puppet's body has a place for; the others are said by `puppetNotes`. */
export const SHOWN_MEASURES: readonly MeasureName[] = ['height', ...SHOWN]
const BUILDS: Record<Build, { height: number; shares: Partial<Record<Shown, number>> }> = {
  person: { height: 1.71, shares: {} },
  woman: { height: 1.63, shares: { waist: 0.9, hip: 1.06, shoulders: 0.94, chest: 1 } },
  man: { height: 1.78, shares: { waist: 0.98, hip: 0.93, shoulders: 1.1, chest: 1.03 } },
}
const GIRTHS: readonly Shown[] = ['chest', 'waist', 'hip', 'upperArm', 'thigh']

/** All lengths in metres, barefoot on the floor; widths and depths are halves. */
export interface Sizes {
  height: number
  sole: number
  /** The head: its middle, half of its height (the unit of everything in the face), of its width and its depth. */
  head: { y: number; tall: number; wide: number; deep: number; full: number }
  hip: number
  crotch: number
  waist: number
  shoulder: number
  /** Half of the trunk's breadth at the shoulders, the chest, the waist and the hips, and depth against breadth. */
  wide: { shoulder: number; chest: number; waist: number; hip: number }
  deep: number
  legAt: number
  leg: number
  ankle: number
  /** From the ankle to the joint of the toes. */
  foot: number
  arm: { long: number; thick: number }
  hand: number
}

/** A field of the face: as written, else as the seed throws it, else the average. */
export function fieldOf(person: Person): (group: string, field: string) => number {
  const face = (person.face ?? {}) as Record<string, Record<string, number> | undefined>
  const seed = seedOf(person, 'face')
  return (group, field) =>
    face[group]?.[field] ?? (seed === undefined ? 0 : clamp(normal(seed, 'puppet', group, field), -2, 2))
}

/** Each measure against that of an average person of this height: 1 is average. */
function sharesOf({ body = {} }: Person, height: number, seed: number | undefined): Record<Shown, number> {
  const build = BUILDS[body.build ?? USUAL.build].shares
  const said = (name: Shown) => (body[name] === undefined ? undefined : body[name] / (USUAL_SHARES[name] * height))
  const lean = (name: Shown) =>
    (build[name] ?? 1) * (1 + (seed === undefined ? 0 : 0.06 * normal(seed, 'puppet', name)))
  // Who gives one girth gets the others half of the way there: a large waist alone is a stout person.
  const written = GIRTHS.flatMap((name) => (said(name) === undefined ? [] : [said(name)! / lean(name)]))
  const stout = written.length ? 1 + 0.5 * (written.reduce((sum, x) => sum + x, 0) / written.length - 1) : 1
  return Object.fromEntries(
    SHOWN.map((name) => [name, said(name) ?? lean(name) * (GIRTHS.includes(name) ? stout : 1)]),
  ) as Record<Shown, number>
}

/** A difference from the average, larger than life: a simple shape has to say it louder. */
const louder = (share: number, by: number, low = 0.7, high = 1.6) => clamp(1 + by * (share - 1), low, high)

export function sizesOf(person: Person): Sizes {
  const { body = {}, style = {} } = person
  const field = fieldOf(person)
  const seed = seedOf(person, 'body')
  const usual = BUILDS[body.build ?? USUAL.build].height
  const height = body.height ?? usual * (1 + (seed === undefined ? 0 : 0.03 * normal(seed, 'puppet', 'height')))
  const share = sharesOf(person, height, seed)
  // `style` is measured on a natural body; a head that is large already takes half of what it says.
  const half = (factor = 1) => 1 + 0.5 * (factor - 1)
  const tall = 0.183 * height * half(style.head) * (1 + 0.025 * field('shape', 'length'))
  const chin = height - 2 * tall
  const hip = 0.27 * height * louder(share.inseam, 1.2, 0.75, 1.3)
  const shoulder = chin + 0.012 * height
  const trunk = shoulder - hip
  const shoes = wearOf(person).find(({ kind }) => sortOf(kind) === 'shoes')
  const thick = 0.028 * height * louder(share.upperArm, 1)
  const wide = {
    shoulder: 0.095 * height * louder(share.shoulders, 1.6),
    chest: 0.092 * height * louder(share.chest, 1.8),
    waist: 0.09 * height * louder(share.waist, 1.8),
    hip: 0.098 * height * louder(share.hip, 1.3),
  }
  // Arms hang beside the trunk, not in it: who is stout is broad at the shoulders too.
  wide.shoulder = Math.max(wide.shoulder, 0.93 * Math.max(wide.chest, wide.waist, wide.hip))
  return {
    ...{ height, hip, shoulder, crotch: hip - 0.035 * height, waist: hip + 0.24 * trunk },
    sole: shoes ? ((shoes as Shoes).soleHeight ?? USUAL[(shoes as Shoes).kind].soleHeight) : 0,
    head: {
      y: chin + tall,
      tall,
      wide: tall * (1.04 + 0.035 * field('shape', 'width')),
      deep: tall * (0.84 + 0.03 * field('shape', 'depth')),
      full: clamp(0.045 + 0.022 * field('jaw', 'width') + 0.026 * field('cheeks', 'full'), -0.06, 0.15),
    },
    wide,
    deep: 0.76,
    legAt: 0.054 * height * louder(share.hip, 0.9),
    leg: 0.042 * height * louder(share.thigh, 1),
    ankle: 0.04 * height,
    foot: 0.066 * height * half(style.feet),
    arm: { long: 0.225 * height * louder(share.arm, 1.2), thick },
    hand: 0.041 * height * half(style.hands),
  }
}

export const skinOf = (person: Person): Rgb => rgb(person.skin?.color ?? USUAL.skin.color)
