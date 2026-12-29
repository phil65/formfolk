export { type Actor, createActor, type GoOptions } from './actor.js'
export { type Feeling, FEELING_NAMES, FEELINGS, type FeelingShape } from './feelings.js'
export { type Gait, GAITS, type GaitShape, MANNERS, type MannerShape } from './gaits.js'
export {
  type Gesture,
  type GestureKey,
  type GestureName,
  GESTURE_NAMES,
  GESTURES,
  type HandShape,
  type Made,
  makeGesture,
} from './gestures.js'
export { type Order, ORDER_NAMES, ordersGuide, tell, type Answer } from './orders.js'
export { rigOf, type Rig, type Side } from './rig.js'
export { ACTED_SHAPES } from './shapes.js'
export type { ActorOptions, Direction, Seat, Span, Where } from './types.js'
