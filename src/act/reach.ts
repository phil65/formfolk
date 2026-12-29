import { about, add, between, cross, dot, inverse, length, scaled, sub, times, turned, unit } from '../figure/math.js'
import { jointsOf } from '../figure/pose.js'
import type { JointName, Pose, Quat, Vec3 } from '../figure/types.js'
import { handAxes } from './hands.js'
import { middle } from './limbs.js'
import type { Rig, Side } from './rig.js'

/**
 * Where a hand is in a key of a gesture. Directions are the person's own, as they stand upright: x to their left, y up,
 * z forward.
 */
export interface HandPlace {
  /**
   * Where the middle of the hand is (the knuckle of its middle finger), from a joint: in metres on somebody 1.7 m tall,
   * in proportion on everybody else. From `head` or an eye it is in proportion to the head instead, so a hand at the
   * chin is near the chin of a large head too.
   */
  at: Vec3
  /** The joint `at` counts from; the chest (`spine_3`) without. Not one of the same arm. */
  from?: JointName
  /** Where the fingers point, and where the palm faces. Without them the hand lies as the forearm carries it. */
  fingers?: Vec3
  palm?: Vec3
  /** Where the elbow points; down, out and a little back without. */
  elbow?: Vec3
}

/** The eyes of somebody 1.7 m tall are this high, and this far apart. */
const EYES = { high: 1.6, apart: 0.06 }
const HEAD: readonly JointName[] = ['head', 'left_eye', 'right_eye']

/** How much larger than on somebody 1.7 m tall a way from a joint is on this figure. */
function larger({ figure, rest, joint }: Rig, from: JointName): number {
  if (!HEAD.includes(from)) return figure.measures.eyeHeight / EYES.high
  return length(sub(rest[joint.left_eye]!, rest[joint.right_eye]!)) / EYES.apart || 1
}

/** How a joint stands in a pose of somebody who stands upright, facing +z. */
function standing(rig: Rig, pose: Pose, j: number): Quat {
  let q: Quat = [0, 0, 0, 1]
  for (let at = j; at >= 0; at = rig.parent[at]!) {
    q = times([pose.turns[at * 4]!, pose.turns[at * 4 + 1]!, pose.turns[at * 4 + 2]!, pose.turns[at * 4 + 3]!], q)
  }
  return q
}

/** The turn about `axis` that brings `from` as near to `to` as it gets. */
function twist(axis: Vec3, from: Vec3, to: Vec3): Quat {
  const flat = (v: Vec3): Vec3 => sub(v, scaled(axis, dot(v, axis)))
  const [a, b] = [flat(from), flat(to)]
  if (length(a) < 1e-6 || length(b) < 1e-6) return [0, 0, 0, 1]
  return about(axis, (Math.atan2(dot(cross(a, b), axis), dot(a, b)) * 180) / Math.PI)
}

/**
 * Puts a hand somewhere in a pose of somebody who stands: the arm bends so that the middle of the hand is there, as far
 * as it reaches, and the hand turns to where its fingers and its palm are to face.
 */
export function placeHand(rig: Rig, pose: Pose, side: Side, place: HandPlace): void {
  const { figure, joint, rest } = rig
  const arm = rig.arms[side]
  const from = place.from ?? 'spine_3'
  const places = jointsOf(figure, pose)
  const at = (j: number): Vec3 => [places[j * 3]!, places[j * 3 + 1]!, places[j * 3 + 2]!]
  const to = add(at(joint[from]), scaled(place.at, larger(rig, from)))
  const out = side === 'left' ? 1 : -1
  const pole = place.elbow ?? [0.6 * out, -0.6, -0.5]
  const shoulder = at(arm.arm)
  const under = standing(rig, pose, rig.parent[arm.arm]!)
  const axes = handAxes(figure, side)
  /** From the wrist to the middle of the hand, as the figure was grown. */
  const palm = sub(rest[joint[`${side}_hand_middle_1`]]!, rest[arm.hand]!)
  let wrist = to
  let [upper, fore, hand] = [under, under, under]
  // Where the wrist has to be depends on how the hand lies, and that on the forearm: a few rounds settle it.
  for (let round = 0; round < 8; round++) {
    const { middle: elbow, end } = middle(shoulder, wrist, arm.upper, arm.fore, pole)
    upper = times(between(turned(under, arm.upperRest), sub(elbow, shoulder)), under)
    fore = times(between(turned(upper, arm.foreRest), sub(end, elbow)), upper)
    hand = fore
    if (place.fingers) hand = times(between(turned(fore, axes.along), place.fingers), fore)
    if (place.palm) hand = times(twist(unit(turned(hand, axes.along)), turned(hand, axes.palm), place.palm), hand)
    wrist = sub(to, turned(hand, palm))
  }
  pose.turns.set(times(inverse(under), upper), arm.arm * 4)
  pose.turns.set(times(inverse(upper), fore), arm.elbow * 4)
  pose.turns.set(times(inverse(fore), hand), arm.hand * 4)
}
