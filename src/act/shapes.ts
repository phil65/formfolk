import { type ShapeName, SHAPES } from '../model/names.js'
import { FEELING_FACES, shapeIndex } from './feelings.js'
import { SPEECH_SHAPES } from './say.js'

/** The shapes that turn the eyes and shut the lids, by their number. */
export const EYE_SHAPES = {
  left: [shapeIndex('eyes_look_left_l'), shapeIndex('eyes_look_left_r')],
  right: [shapeIndex('eyes_look_right_l'), shapeIndex('eyes_look_right_r')],
  up: [shapeIndex('eyes_look_up_l'), shapeIndex('eyes_look_up_r')],
  down: [shapeIndex('eyes_look_down_l'), shapeIndex('eyes_look_down_r')],
  closed: [shapeIndex('eyes_closed_l'), shapeIndex('eyes_closed_r')],
}

const acted = new Set([
  ...Object.values(FEELING_FACES).flatMap((face) => face.map(([shape]) => shape)),
  ...SPEECH_SHAPES,
  ...Object.values(EYE_SHAPES).flat(),
])

/**
 * The face shapes an actor moves by itself: for feelings, speech, looking and blinking. A figure that has them all
 * shows all of that; the others are moved only by `face`, by hand.
 */
export const ACTED_SHAPES: readonly ShapeName[] = SHAPES.filter((_, shape) => acted.has(shape))
