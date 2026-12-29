export { type Actor, createActor, type GoOptions } from './actor.js'
export { checkMotion, type CheckOptions, type MotionFinding, type MotionPart, type MotionReport } from './check.js'
export { type Feeling, FEELING_NAMES, FEELINGS, type FeelingShape } from './feelings.js'
export { type Gait, GAITS, type GaitShape, MANNERS, type MannerShape } from './gaits.js'
export {
  type Gesture,
  type GestureKey,
  type GestureName,
  GESTURE_NAMES,
  GESTURES,
  type Made,
  makeGesture,
} from './gestures.js'
export { checkGesture } from './given.js'
export {
  type Finger,
  type Fingers,
  type FingerShape,
  HAND_SHAPE_NAMES,
  HAND_SHAPES,
  type HandShape,
  shapeHand,
} from './hands.js'
export { type Ease, EASES } from './math.js'
export type { Carry } from './grasp.js'
export { type Order, ORDER_NAMES, ordersGuide, tell, type Answer } from './orders.js'
export type { HandPlace } from './reach.js'
export { rigOf, type Rig, type Side } from './rig.js'
export { ACTED_SHAPES } from './shapes.js'
export type { TakeOptions, ThingNow } from './things.js'
export type { ActorOptions, Direction, Seat, Span, Where } from './types.js'
