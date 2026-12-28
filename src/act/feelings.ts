import { type ShapeName, SHAPES } from '../model/names.js'

type Amounts = Partial<Record<ShapeName, number>>

/** Both sides of a shape that has a left and a right one. */
const both = (name: string, amount: number): Amounts => ({ [`${name}_l`]: amount, [`${name}_r`]: amount })

/** A feeling at its full amount: what the face does, and how the body is held. */
export interface FeelingShape {
  face: Amounts
  /** Degrees the back is bent forward, the head is held down and tilted, and the shoulders are pulled up. */
  back?: number
  head?: number
  tilt?: number
  shoulders?: number
}

/** The feelings there are. Several at once add up: `happy` 0.6 with `tired` 0.4. */
export const FEELINGS = {
  happy: {
    face: { ...both('lip_corner_puller', 1), ...both('cheek_raiser', 0.7), jaw_drop: 0.2 },
    ...{ back: -1.5, head: -2 },
  },
  laughing: {
    face: {
      ...both('lip_corner_puller', 1),
      ...both('cheek_raiser', 1),
      ...both('lid_tightener', 0.5),
      jaw_drop: 0.7,
    },
    ...{ back: -3, head: -6 },
  },
  sad: {
    face: { ...both('inner_brow_raiser', 1), ...both('lip_corner_depressor', 1), chin_raiser_b: 0.5 },
    ...{ back: 7, head: 13, shoulders: -3 },
  },
  angry: {
    face: {
      ...both('brow_lowerer', 1),
      ...both('lid_tightener', 0.8),
      ...both('lip_pressor', 0.8),
      ...both('nose_wrinkler', 0.5),
    },
    ...{ back: 2, head: 5, shoulders: 3 },
  },
  afraid: {
    face: {
      ...both('inner_brow_raiser', 1),
      ...both('outer_brow_raiser', 0.4),
      ...both('upper_lid_raiser', 1),
      ...both('lip_stretcher', 0.8),
      jaw_drop: 0.25,
    },
    ...{ back: -3, head: -2, shoulders: 7 },
  },
  surprised: {
    face: {
      ...both('inner_brow_raiser', 1),
      ...both('outer_brow_raiser', 1),
      ...both('upper_lid_raiser', 1),
      jaw_drop: 0.6,
    },
    ...{ back: -2, head: -3, shoulders: 2 },
  },
  disgusted: {
    face: { ...both('nose_wrinkler', 1), ...both('upper_lip_raiser', 0.8), ...both('brow_lowerer', 0.5) },
    ...{ back: -2, head: -1, tilt: 4 },
  },
  tired: {
    face: { ...both('eyes_closed', 0.45), ...both('inner_brow_raiser', 0.3), ...both('lip_corner_depressor', 0.25) },
    ...{ back: 6, head: 8, shoulders: -3 },
  },
  thinking: {
    face: {
      ...{ brow_lowerer_l: 0.6, outer_brow_raiser_r: 0.7, inner_brow_raiser_r: 0.4 },
      ...both('lip_pressor', 0.5),
      ...{ mouth_left: 0.5 },
    },
    ...{ head: -2, tilt: 7 },
  },
  asleep: { face: { ...both('eyes_closed', 1) }, ...{ back: 4, head: 18 } },
} satisfies Record<string, FeelingShape>

export type Feeling = keyof typeof FEELINGS
export const FEELING_NAMES = Object.keys(FEELINGS) as Feeling[]

/** The shapes of each feeling by their number, worked out once. */
export const FEELING_FACES: Record<Feeling, [shape: number, amount: number][]> = Object.fromEntries(
  FEELING_NAMES.map((name) => [
    name,
    Object.entries(FEELINGS[name].face).map(([shape, amount]) => [SHAPES.indexOf(shape as ShapeName), amount]),
  ]),
) as Record<Feeling, [number, number][]>

export const shapeIndex = (name: ShapeName): number => SHAPES.indexOf(name)
