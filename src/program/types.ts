/**
 * What a figure program gets and gives. A program is one file, `<name>.figure.ts`, that draws every person its own way; it
 * may name these types with `import type { … } from 'formfolk'`.
 */
import type { Draft } from '../draft/types.js'
import type { MeasureName } from '../figure/types.js'
import type { Bottom, Color, Dress, Hair, LookValues, Shoes, Top, Walk, WearFile } from '../person/types.js'

// The guide for writers shows this file from here on.

/** A person as a program hears them: every field is there, with the usual value where the text says nothing. */
export interface HeardPerson {
  /** '' for somebody without one. */
  name: string
  /** 0 for somebody without one. Dice know it already. */
  seed: number
  build: 'person' | 'woman' | 'man'
  /** Metres, barefoot: 1 (a child) to 2.4. */
  height: number
  /**
   * Metres, girths all around: `body.waist / person.height` says who is stout. What the text leaves out is that of an
   * average body of this build and height, stouter or slimmer when another girth of theirs is.
   */
  body: Record<MeasureName, number>
  /** Numbers from -3 to 3: 0 is the average, 1 clearly more than usual, 2 striking. */
  face: {
    shape: { width: number; length: number; depth: number }
    /** `chin`: how far it stands out; `height`: from mouth to chin. */
    jaw: { width: number; chin: number; height: number }
    cheeks: { width: number; full: number }
    nose: { length: number; width: number; depth: number }
    mouth: { width: number; full: number; color: Color }
    /** `tilt` above 0: the outer corners are higher. `color`: the iris. */
    eyes: { size: number; apart: number; tilt: number; color: Color }
    brows: { height: number; thick: number; color: Color }
    ears: { size: number }
  }
  /** Factors on what your kind has: head 1.3 is a head larger by 0.3. `plain`: 0 to 1, a face with less in it. */
  style: { head: number; eyes: number; hands: number; feet: number; plain: number }
  /** `blush`: 0 to 1, how red the cheeks are. */
  skin: { color: Color; blush: number }
  /** `length` and `volume` from 0 to 1. A bald head has a style, `bald`, and the rest means nothing. */
  hair: Required<Hair>
  /** From the inside out; `[]` is nothing at all. At most one of each kind, one on the legs, one on the feet. */
  wear: HeardGarment[]
  manner: Walk
  /**
   * The fields that the text itself says: `['name', 'body.height', 'face.nose.width', 'wear', 'wear[0].kind']`. All others
   * are filled in, and dice may move those a little.
   */
  given: string[]
}
/** `fit`: 0 tight, 1 loose. */
export type HeardGarment = HeardTop | HeardBottom | HeardDress | HeardShoes | HeardCustom
/** One type for each kind: after `one.kind === 'boots'` it is known. */
type EachKind<G extends { kind: string }> = { [K in G['kind']]: Required<G> & { kind: K } }[G['kind']]
/**
 * A shirt, sweater, jacket or coat. `sleeves`: 0 at the shoulder, 0.5 the elbow, 1 the wrist. `length`: 0 at the ribs, 0.5 the
 * hip, 1 the middle of the thigh (coat: 0 hip, 0.5 knee, 1 ankle). `neck`: crew, v, scoop, square, boat, collar or roll. `open`: a jacket or coat worn open.
 */
export type HeardTop = EachKind<Top>
/** Trousers or a skirt. `length`: 0 at the hip, 0.5 the knee, 1 the ankle. `flare`: 0 to 1, wider downwards. `pleats`: 0 to 1. */
export type HeardBottom = EachKind<Bottom>
/** A dress: bodice and skirt. `belt`: `#rrggbb`, or `''` when none. */
export type HeardDress = Required<Omit<Dress, 'belt'>> & { belt: Color }
/** Shoes, boots or sandals. `soleHeight`: metres. `shaft`: of boots, 0 ends at the ankle, 1 at the knee; 0 for others. */
export type HeardShoes = EachKind<Shoes>
/** A custom `.wear.ts` garment entry. */
export interface HeardCustom {
  kind: 'custom'
  from: WearFile
  color: Color
  fit: number
  values: LookValues
}

/** Chance by name: the same name for the same person is always the same number, so each decision needs one of its own. */
export interface FigureDice {
  between(name: string, from: number, to: number): number
  /** A whole number, both included. */
  whole(name: string, from: number, to: number): number
  pick<T>(name: string, list: readonly T[]): T
  /** True for this share of all people, from 0 to 1. */
  chance(name: string, share: number): boolean
}

/** One thing that can be set, as a small part of JSON Schema. It always has a default. */
export type FigureOption = { title?: string; description?: string } & (
  | { type: 'number' | 'integer'; minimum: number; maximum: number; multipleOf?: number; default: number }
  | { type: 'boolean'; default: boolean }
  /** One of some words. */
  | { type: 'string'; enum: readonly string[]; default: string }
  /** `#rrggbb` */
  | { type: 'string'; format: 'color'; default: string }
  /** One of some words, or any color. */
  | { type: 'string'; anyOf: readonly [{ enum: readonly string[] }, { format: 'color' }]; default: string }
)
/** What a program exports as `options`: up to 12, each by its name. */
export type FigureOptions = Readonly<Record<string, FigureOption>>
/** What the third argument of a program is, with its options written `as const`: `OptionsOf<typeof options>`. */
export type OptionsOf<Own extends FigureOptions> = {
  [Name in keyof Own]: Own[Name] extends { type: 'boolean' }
    ? boolean
    : Own[Name] extends { type: 'number' | 'integer' }
      ? number
      : Own[Name] extends { enum: readonly (infer Word)[] }
        ? Word
        : Own[Name] extends { anyOf: readonly [{ enum: readonly (infer Word)[] }, unknown] }
          ? Word | Color
          : Color
}

/** What a file exports as its default: `export default function figure(person, dice, set)`. */
export type FigureFunction<Own extends FigureOptions = FigureOptions> = (
  person: HeardPerson,
  dice: FigureDice,
  set: OptionsOf<Own>,
) => Draft
