import { type ShapeName, SHAPES } from '../model/names.js'
import type { Pose } from './types.js'

/** Both sides of a shape that has a left and a right one. */
const both = (name: string, amount: number): Partial<Record<ShapeName, number>> => ({
  [`${name}_l`]: amount,
  [`${name}_r`]: amount,
})

/**
 * Faces to look at a figure with, as amounts of the model's shapes: a start, until acting makes faces from feelings.
 * They are what the pictures in `docs/pictures` show.
 */
export const MOODS = {
  calm: {},
  smile: { ...both('lip_corner_puller', 1), ...both('cheek_raiser', 0.7), jaw_drop: 0.2 },
  laugh: { ...both('lip_corner_puller', 1), ...both('cheek_raiser', 1), ...both('lid_tightener', 0.5), jaw_drop: 0.7 },
  angry: {
    ...both('brow_lowerer', 1),
    ...both('lid_tightener', 0.8),
    ...both('lip_pressor', 0.8),
    ...both('nose_wrinkler', 0.5),
  },
  sad: { ...both('inner_brow_raiser', 1), ...both('lip_corner_depressor', 1), chin_raiser_b: 0.5 },
  surprised: {
    ...both('inner_brow_raiser', 1),
    ...both('outer_brow_raiser', 1),
    ...both('upper_lid_raiser', 1),
    jaw_drop: 0.6,
  },
  asleep: { ...both('eyes_closed', 1) },
  disgusted: { ...both('nose_wrinkler', 1), ...both('upper_lip_raiser', 0.8), ...both('brow_lowerer', 0.5) },
} satisfies Record<string, Partial<Record<ShapeName, number>>>

export type MoodName = keyof typeof MOODS

/** Puts a face on a pose: the shapes of the mood at `amount`, all others at rest. */
export function express(pose: Pose, mood: MoodName, amount = 1): void {
  pose.shapes.fill(0)
  for (const [name, value] of Object.entries(MOODS[mood])) {
    pose.shapes[SHAPES.indexOf(name as ShapeName)] = amount * value
  }
}
