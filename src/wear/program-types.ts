/**
 * What a garment program gets and gives. A program is one file, `<name>.wear.ts`, that builds one garment as plain
 * `Piece[]` data; it may name these types with `import type { … } from 'formfolk'`.
 */
import type { MeasureName } from '../figure/types.js'
import type { Build, Color } from '../person/types.js'
import type { FigureDice, FigureOption, FigureOptions, OptionsOf } from '../program/types.js'
import type { Piece } from './piece.js'

// The guide for writers shows this file from here on.

/** A body as a garment program hears it: measures, vertical levels, heights and garment fields, with no vertices. */
export interface HeardBody {
  /** '' for somebody without one. */
  name: string
  /** 0 for somebody without one. Dice know it already. */
  seed: number
  build: Build
  /** Metres, barefoot. */
  height: number
  /** All 11 body measures in metres: height, chest, underbust, waist, hip, neck, shoulders, upperArm, thigh, arm, inseam. */
  body: Record<MeasureName, number>
  /** Key vertical levels on the torso scale (`Region.level` / `Ring.level`: 0 base of neck, 1 crotch). */
  levels: {
    waist: number
    hips: number
    crotch: number
    thigh: number
    knee: number
    calf: number
    ankle: number
    floor: number
  }
  /** Heights of key landmarks in metres over the bare soles (`Region.height`). */
  heights: {
    neck: number
    shoulder: number
    waist: number
    hips: number
    crotch: number
    knee: number
    ankle: number
  }
  /** Factors on natural proportions. */
  style: { head: number; eyes: number; hands: number; feet: number; plain: number }
  /** Garment entry fields from `person.wear`, with defaults filled in. */
  garment: {
    color: Color
    /** 0 tight, 1 loose. */
    fit: number
  }
  /** Which fields the garment entry itself set (`['color', 'fit', 'values.length']`). */
  given: string[]
}

/** Named dice handed to a garment program: the same name for the same person always gives the same number. */
export type WearDice = FigureDice
/** One option a garment program may export in `export const options = { … } as const`. */
export type WearOption = FigureOption
/** Up to 12 options exported by a garment program. */
export type WearOptions = FigureOptions

/** What a `.wear.ts` file exports as its default: `export default function wear(body, dice, set)`. */
export type WearFunction<Own extends WearOptions = WearOptions> = (
  body: HeardBody,
  dice: WearDice,
  set: OptionsOf<Own>,
) => Piece[]
