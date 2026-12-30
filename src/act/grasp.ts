import { about, add, between, cross, dot, length, scaled, sub, times, turned, unit } from '../figure/math.js'
import { jointsOf, restPose, turnOf } from '../figure/pose.js'
import type { Figure, JointName, Quat, Vec3 } from '../figure/types.js'
import {
  type Finger,
  type FingerShape,
  type Fingers,
  fleshOf,
  handAxes,
  handJoints,
  shapeHand,
  thumbTo,
} from './hands.js'
import { clamp, RAD, slerp, smooth } from './math.js'
import type { Rig, Side } from './rig.js'
import { missingOf, type Round, thumbRound } from './thumb.js'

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
  /** How the thing's axes lie in the hand: at a slant too, about the way the palm faces. */
  mount: Quat
  /** The fingers around it, and as they come to it: a joint and its turn. */
  closed: [joint: number, turn: Quat][]
  coming: [joint: number, turn: Quat][]
  /** How far down the thing the fingers go from `at`, open or closed, in metres. */
  low: number
}

/** Half of how thick palm and fingers are, from the skin; hands without any are taken to be as slim as a grown person's. */
function thickness(figure: Figure, side: Side, palm: Vec3): Record<'palm' | 'finger' | 'thumb', number> {
  const { joints, skinning } = figure.skeleton
  const over: Record<'palm' | 'finger' | 'thumb', number[]> = { palm: [], finger: [], thumb: [] }
  const wrist = joints.findIndex(({ name }) => name === `${side}_hand`)
  const fingers = new Set(['index', 'middle', 'ring'].flatMap((f) => [1, 2].map((n) => `${side}_hand_${f}_${n}`)))
  const place = (n: number) => joints.find(({ name }) => name === `${side}_hand_thumb_${n}`)!.rest
  const flesh = fleshOf(sub(place(3), place(2)), palm, side)
  const thumbs = new Set([2, 3].map((n) => `${side}_hand_thumb_${n}`))
  for (const part of figure.parts) {
    for (let v = 0; v < part.positions.length / 3; v++) {
      const j = skinning[part.joints[v * 4]!]!.follows
      const { name } = joints[j]!
      const kind = j === wrist ? 'palm' : fingers.has(name) ? 'finger' : thumbs.has(name) ? 'thumb' : undefined
      if (!kind) continue
      const at: Vec3 = [part.positions[v * 3]!, part.positions[v * 3 + 1]!, part.positions[v * 3 + 2]!]
      over[kind].push(dot(sub(at, joints[j]!.rest), kind === 'thumb' ? flesh : palm))
    }
  }
  const knuckle = length(sub(joints.find(({ name }) => name === `${side}_hand_middle_1`)!.rest, joints[wrist]!.rest))
  // Most of it, not the most: the ball of the thumb is thicker than where a handle lies.
  const most = (list: number[], usual: number) =>
    list.length ? Math.max(0.002, list.sort((a, b) => a - b)[Math.floor(list.length * 0.85)]!) : usual * knuckle
  return { palm: most(over.palm, 0.15), finger: most(over.finger, 0.1), thumb: most(over.thumb, 0.1) }
}

/** The turn that brings y to `up` and z to `ahead`, two directions square to each other. */
function standingAs(up: Vec3, ahead: Vec3): Quat {
  const first = between([0, 1, 0], up)
  const [x, z] = [turned(first, [1, 0, 0]), turned(first, [0, 0, 1])]
  return times(about(up, Math.atan2(dot(ahead, x), dot(ahead, z)) / RAD), first)
}

/**
 * How the thing's axes lie in a hand. With a `slant`, a hand around something that stands has its fingers so many degrees
 * down: the thing lies across palm and fingers at that angle then.
 */
export function mountOf({ figure }: Rig, side: Side, carry: Carry, slant = 0): Quat {
  const { along, across, palm } = handAxes(figure, side)
  const mount = carry === 'upright' ? standingAs(across, along) : standingAs(scaled(along, -1), across)
  return slant === 0 ? mount : times(about(palm, side === 'left' ? slant : -slant), mount)
}

const STEPS = 24
const FOUR = ['index', 'middle', 'ring', 'pinky'] as const
/** A thumb goes no further than this over the fingers. */
const OVER = 0.85
/** As shares of the hand up to the knuckles: */
const SHARES = {
  /** where a thing lies, from the wrist, and how much farther out a thick one may be; */
  ahead: 0.83,
  out: 0.38,
  /** the thickness over which a thumb goes from over the fingers to the other side of the thing. */
  round: 0.09,
  /** and as if so much thicker the thing is for a thumb that only begins to go round it: halfway it stays clear then. */
  wider: 0.2,
}

/** The greatest share for which something is so, when it is for small ones and not for 1. */
function mostWith(so: (share: number) => boolean): number {
  let [low, high] = [0, 1]
  for (let i = 0; i < 5; i++) {
    const middle = (low + high) / 2
    if (so(middle)) low = middle
    else high = middle
  }
  return low
}

/**
 * A hand around something `thick` metres through, at a slant or straight: every finger closes joint by joint until it lies
 * against it. The thumb lies over the fingers round something thin, and round the near side of something thick.
 */
export function graspOf(rig: Rig, side: Side, thick: number, carry: Carry, slant = 0): Grasp {
  const { figure, joint } = rig
  const { along, across, palm } = handAxes(figure, side)
  const half = thickness(figure, side, palm)
  const from = (name: string): Vec3 => sub(rig.rest[joint[name as JointName]]!, rig.rest[joint[`${side}_hand`]]!)
  const knuckle = dot(from(`${side}_hand_middle_1`), along)
  const wide = (dot(from(`${side}_hand_index_1`), across) + dot(from(`${side}_hand_pinky_1`), across)) / 2
  // Against the palm, a little before the knuckles.
  const [ahead, off] = [SHARES.ahead * knuckle, half.palm + thick / 2]
  const fingers: Partial<Record<Finger, FingerShape>> = {}
  const pose = restPose(figure)
  const mount = mountOf(rig, side, carry, slant)
  let at = add(add(scaled(along, ahead), scaled(palm, off)), scaled(across, wide))
  const up = turned(mount, [0, 1, 0])
  /** The line the fingers close round, through the middle of the thing. */
  const middle = slant === 0 ? across : up
  /** Where a joint is in a pose of the hand alone, from the middle of the thing. */
  const fromMiddle = (places: Float32Array, name: string): Vec3 => {
    const [j, wrist] = [joint[name as JointName] * 3, joint[`${side}_hand`] * 3]
    const from = (axis: 0 | 1 | 2) => places[j + axis]! - places[wrist + axis]!
    return sub([from(0), from(1), from(2)], at)
  }
  /** How near a bone of a finger comes to that line: from the middle of the bone to its end. */
  const near = (finger: Finger, bone: number, line = middle): number => {
    shapeHand(figure, pose, side, fingers)
    const places = jointsOf(figure, pose)
    const [a, b] = [bone, bone + 1].map((n) => fromMiddle(places, `${side}_hand_${finger}_${n}`)) as [Vec3, Vec3]
    return Math.min(...[0.5, 0.75, 1].map((s) => length(cross(line, add(a, scaled(sub(b, a), s))))))
  }
  fingers.thumb = { bend: [OVER, OVER, OVER] }
  // From 0, over the fingers, to 1, on the other side of the thing: how far it would go into the thing over the fingers.
  const deep = thick / 2 + 0.4 * half.finger - Math.min(near('thumb', 2, across), near('thumb', 3, across))
  // A hand whose joints lie in one place has no thumb to go round anything.
  const share = knuckle > 1e-6 ? smooth(deep / (SHARES.round * knuckle)) : 0
  const [root, ...ends] = [1, 2, 3, 4].map((n) => from(`${side}_hand_thumb_${n}`)) as [Vec3, Vec3, Vec3, Vec3]
  const long = ends.map((end, n) => length(sub(end, [root, ...ends][n]!)))
  const way = unit(sub(along, scaled(middle, dot(along, middle))))
  const round: Round = {
    line: middle,
    ahead: way,
    palm,
    half: thick / 2 + (1 - share) * SHARES.wider * knuckle,
    slant,
    thumb: { long, half: half.thumb },
  }

  const clear = thick / 2 + half.finger
  /** Closes a finger, and says whether it gets round the thing: one that is too short ends in it or on this side of it. */
  const closes = (finger: Finger): boolean => {
    const bend: [number, number, number] = [0, 0, 0]
    fingers[finger] = { bend }
    for (const n of [0, 1, 2] as const) {
      for (let step = 1; step <= STEPS && near(finger, n + 1) > clear; step++) bend[n] = step / STEPS
    }
    const inside = Math.min(near(finger, 2), near(finger, 3)) < clear - 0.4 * half.finger
    return !inside && dot(fromMiddle(jointsOf(figure, pose), `${side}_hand_${finger}_3`), way) > 0
  }
  // Something thick is farther out in the hand, so that the thumb gets round it, as far as all fingers still do.
  const inner = at
  const out = share * clamp(missingOf(round, sub(root, at)), 0, SHARES.out * knuckle)
  const outBy = (part: number) => (at = add(inner, scaled(way, part * out)))
  outBy(1)
  const short = FOUR.filter((finger) => !closes(finger))
  if (out > 0 && short.length) {
    outBy(mostWith((part) => (outBy(part), short.every(closes))))
    FOUR.forEach(closes)
  }

  const tips = FOUR.flatMap((finger) => [3, 4].map((n) => `${side}_hand_${finger}_${n}`))
  let low = 0
  const turnsOf = (shape: Fingers, open: boolean): [number, Quat][] => {
    shapeHand(figure, pose, side, shape)
    const places = jointsOf(figure, pose)
    const down = tips.map((name) => -dot(fromMiddle(places, name), up))
    low = Math.max(low, ...down.map((far) => far + half.finger))
    const thumb = new Map(thumbTo(figure, side, thumbRound(round, sub(root, at), open), sub(way, palm)))
    return handJoints(side).map((name) => {
      const turn = turnOf(pose, joint[name])
      return [joint[name], thumb.has(name) ? slerp(turn, thumb.get(name)!, share) : turn]
    })
  }
  const opened = Object.fromEntries(
    Object.entries(fingers).map(([finger, { bend }]) => [
      finger,
      { bend: bend.map((b) => 0.35 * b), spread: finger === 'thumb' ? 0.4 : 0 },
    ]),
  ) as Fingers
  return {
    ...{ at, mount },
    closed: turnsOf(fingers, false),
    coming: turnsOf(opened, true),
    low,
  }
}
