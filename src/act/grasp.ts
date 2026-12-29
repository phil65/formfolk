import { about, add, between, dot, length, scaled, sub, times, turned } from '../figure/math.js'
import { jointsOf, restPose, turnOf } from '../figure/pose.js'
import type { Figure, JointName, Quat, Vec3 } from '../figure/types.js'
import { type Finger, type FingerShape, type Fingers, handAxes, handJoints, shapeHand } from './hands.js'
import { RAD } from './math.js'
import type { Rig, Side } from './rig.js'

/**
 * How a thing is carried. Both ways it stays as it stands on a table: y up, its z the way they face, its x to their left.
 * `upright`: before them on a bent arm, the closed fingers run around its y (a cup, a torch). `hanging`: at the end of
 * the hanging arm, the fingers run around its z (a bag, a bucket, a stick that lies along z).
 */
export type Carry = 'upright' | 'hanging'

/** A hand closed round something: all of it against the hand as it was grown. */
export interface Grasp {
  /** From the wrist to the middle of what the fingers close round. */
  at: Vec3
  /** How the thing's axes lie in the hand. */
  mount: Quat
  /** The fingers around it, and as they come to it: a joint and its turn. */
  closed: [joint: number, turn: Quat][]
  coming: [joint: number, turn: Quat][]
}

/** Half of how thick palm and fingers are, from the skin; hands without any are taken to be as slim as a grown person's. */
function thickness(figure: Figure, side: Side, palm: Vec3): { palm: number; finger: number } {
  const { joints, skinning } = figure.skeleton
  const over: Record<'palm' | 'finger', number[]> = { palm: [], finger: [] }
  const wrist = joints.findIndex(({ name }) => name === `${side}_hand`)
  const fingers = new Set(['index', 'middle', 'ring'].flatMap((f) => [1, 2].map((n) => `${side}_hand_${f}_${n}`)))
  for (const part of figure.parts) {
    for (let v = 0; v < part.positions.length / 3; v++) {
      const j = skinning[part.joints[v * 4]!]!.follows
      const kind = j === wrist ? 'palm' : fingers.has(joints[j]!.name) ? 'finger' : undefined
      if (!kind) continue
      const at: Vec3 = [part.positions[v * 3]!, part.positions[v * 3 + 1]!, part.positions[v * 3 + 2]!]
      over[kind].push(dot(sub(at, joints[j]!.rest), palm))
    }
  }
  const knuckle = length(sub(joints.find(({ name }) => name === `${side}_hand_middle_1`)!.rest, joints[wrist]!.rest))
  // Most of it, not the most: the ball of the thumb is thicker than where a handle lies.
  const most = (list: number[], usual: number) =>
    list.length ? Math.max(0.002, list.sort((a, b) => a - b)[Math.floor(list.length * 0.85)]!) : usual * knuckle
  return { palm: most(over.palm, 0.15), finger: most(over.finger, 0.1) }
}

/** The turn that brings y to `up` and z to `ahead`, two directions square to each other. */
function standingAs(up: Vec3, ahead: Vec3): Quat {
  const first = between([0, 1, 0], up)
  const [x, z] = [turned(first, [1, 0, 0]), turned(first, [0, 0, 1])]
  return times(about(up, Math.atan2(dot(ahead, x), dot(ahead, z)) / RAD), first)
}

const STEPS = 24
/** A thumb goes no further than this over the fingers. */
const THUMB_MOST = 0.85

/** A hand around something `thick` metres through: every finger closes joint by joint until it lies against it. */
export function graspOf(rig: Rig, side: Side, thick: number, carry: Carry): Grasp {
  const { figure, joint } = rig
  const { along, across, palm } = handAxes(figure, side)
  const half = thickness(figure, side, palm)
  const from = (name: string): Vec3 => sub(rig.rest[joint[name as JointName]]!, rig.rest[joint[`${side}_hand`]]!)
  const knuckle = dot(from(`${side}_hand_middle_1`), along)
  const wide = (dot(from(`${side}_hand_index_1`), across) + dot(from(`${side}_hand_pinky_1`), across)) / 2
  // Against the palm, a little before the knuckles.
  const [ahead, off] = [0.83 * knuckle, half.palm + thick / 2]
  const fingers: Partial<Record<Finger, FingerShape>> = {}
  const pose = restPose(figure)
  /** How near a bone of a finger comes to the middle of the thing, seen along it: from its middle to its end. */
  const near = (finger: Finger, bone: number): number => {
    shapeHand(figure, pose, side, fingers)
    const places = jointsOf(figure, pose)
    const flat = (name: string): [number, number] => {
      const j = joint[name as JointName] * 3
      const wrist = joint[`${side}_hand`] * 3
      const d: Vec3 = [
        places[j]! - places[wrist]!,
        places[j + 1]! - places[wrist + 1]!,
        places[j + 2]! - places[wrist + 2]!,
      ]
      return [dot(d, along) - ahead, dot(d, palm) - off]
    }
    const [a, b] = [flat(`${side}_hand_${finger}_${bone}`), flat(`${side}_hand_${finger}_${bone + 1}`)]
    return Math.min(...[0.5, 0.75, 1].map((s) => Math.hypot(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s)))
  }
  const clear = thick / 2 + half.finger
  for (const finger of ['index', 'middle', 'ring', 'pinky'] as const) {
    const bend: [number, number, number] = [0, 0, 0]
    fingers[finger] = { bend }
    for (const n of [0, 1, 2] as const) {
      for (let step = 1; step <= STEPS && near(finger, n + 1) > clear; step++) bend[n] = step / STEPS
    }
  }
  // A thumb closes over the fingers, and gives a little where it lies on the thing; around something thick it lies
  // along it instead.
  for (let step = STEPS; step >= -STEPS; step--) {
    const share = step / STEPS
    const closed = THUMB_MOST * Math.max(0, share)
    fingers.thumb = { bend: [closed, closed, closed], spread: Math.max(0, -share) }
    if (Math.min(near('thumb', 2), near('thumb', 3)) >= thick / 2 + 0.2 * half.finger) break
  }
  const turnsOf = (shape: Fingers): [number, Quat][] => {
    shapeHand(figure, pose, side, shape)
    return handJoints(side).map((name) => [joint[name], turnOf(pose, joint[name])])
  }
  const opened = Object.fromEntries(
    Object.entries(fingers).map(([finger, { bend, spread = 0 }]) => [
      finger,
      { bend: bend.map((b) => 0.35 * b), spread: finger === 'thumb' ? Math.max(spread, 0.4) : spread },
    ]),
  ) as Fingers
  return {
    at: add(add(scaled(along, ahead), scaled(palm, off)), scaled(across, wide)),
    mount: carry === 'upright' ? standingAs(across, along) : standingAs(scaled(along, -1), across),
    closed: turnsOf(fingers),
    coming: turnsOf(opened),
  }
}
