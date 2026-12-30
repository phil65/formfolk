import {
  about,
  add,
  between,
  cross,
  dot,
  IDENTITY,
  inverse,
  length,
  scaled,
  sub,
  times,
  turned,
  unit,
} from '../figure/math.js'
import type { Figure, JointName, Pose, Quat, Vec3 } from '../figure/types.js'
import { clamp, RAD, slerp } from './math.js'
import type { Side } from './rig.js'

export const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const
export type Finger = (typeof FINGERS)[number]

/**
 * One finger: how far each of its three joints is closed, from the hand outward (0 as it was grown, 1 all the way),
 * and how far it leans away from the middle finger (-1 to 1). A thumb leans out from the hand (1) or lies against it
 * (-1).
 */
export interface FingerShape {
  bend: readonly [number, number, number]
  spread?: number
}

/** A hand finger by finger; a number closes all three joints alike. A finger left out is straight. */
export type Fingers = Partial<Record<Finger, number | FingerShape>>

const each = (shape: (finger: Finger) => number | FingerShape): Fingers =>
  Object.fromEntries(FINGERS.map((finger) => [finger, shape(finger)]))
const folded = { middle: 1, ring: 1, pinky: 1 }

export const HAND_SHAPES = {
  open: {},
  /** Fingers apart. */
  wide: each((finger) => ({
    bend: [0, 0, 0],
    spread: { thumb: 0.5, index: 0.8, middle: 0, ring: 0.6, pinky: 0.8 }[finger],
  })),
  relaxed: { thumb: 0.1, index: 0.15, middle: 0.15, ring: 0.15, pinky: 0.15 },
  fist: { thumb: 1, index: 1, ...folded },
  /** Around a handle: not quite a fist, the thumb lies over the fingers. */
  grip: { thumb: 0.85, index: 0.74, middle: 0.78, ring: 0.82, pinky: 0.86 },
  point: { thumb: 1, index: 0.04, ...folded },
  peace: {
    thumb: 1,
    index: { bend: [0, 0, 0], spread: 0.6 },
    middle: { bend: [0, 0, 0], spread: -0.5 },
    ring: 1,
    pinky: 1,
  },
  'thumb-up': { thumb: { bend: [0, 0, 0], spread: 1 }, index: 1, ...folded },
} satisfies Record<string, Fingers>

export type HandShape = keyof typeof HAND_SHAPES
export const HAND_SHAPE_NAMES = Object.keys(HAND_SHAPES) as HandShape[]

/** Degrees each joint of a finger closes by, from the knuckle outward. */
const CLOSED = [75, 95, 65] as const
/** Degrees a finger leans at most. */
const LEAN = { index: 18, middle: 14, ring: 14, pinky: 22 }
/**
 * Where the three bones of a thumb point, from the hand outward, as shares of along, across and palm: closed over the
 * folded fingers, held out from the hand, and laid against it.
 */
const THUMB: Record<'closed' | 'out' | 'in', readonly Vec3[]> = {
  closed: [
    [0.72, 0.36, 0.6],
    [0.92, 0, 0.4],
    [0.35, -0.9, 0.25],
  ],
  out: [
    [0.35, 0.92, 0.15],
    [0.15, 1, 0],
    [0.1, 1, -0.05],
  ],
  in: [
    [0.85, 0.45, 0.25],
    [0.95, 0.25, 0.15],
    [1, 0.1, 0.1],
  ],
}

export const handJoints = (side: Side): JointName[] =>
  FINGERS.flatMap((finger) => [1, 2, 3].map((n) => `${side}_hand_${finger}_${n}` as JointName))

/**
 * How a hand lies as it was grown: along the fingers, across them from the little finger to the index, and where the
 * palm faces. The three are square to each other.
 */
export function handAxes(figure: Figure, side: Side): { along: Vec3; across: Vec3; palm: Vec3 } {
  const { joints } = figure.skeleton
  const rest = (name: string): Vec3 => joints.find((joint) => joint.name === name)!.rest
  const along = unit(sub(rest(`${side}_hand_middle_1`), rest(`${side}_hand`)))
  const wide = sub(rest(`${side}_hand_index_1`), rest(`${side}_hand_pinky_1`))
  const across = unit(sub(wide, scaled(along, dot(wide, along))))
  return { along, across, palm: scaled(cross(along, across), side === 'left' ? 1 : -1) }
}

/** A direction a share of the way round to another. */
const towards = (from: Vec3, to: Vec3, share: number): Vec3 =>
  share <= 0 ? from : turned(slerp(IDENTITY, between(from, to), share), from)

/** Where the flesh of a thumb faces on an open hand: to the index finger. */
export const fleshOf = (bone: Vec3, palm: Vec3, side: Side): Vec3 =>
  unit(scaled(cross(bone, palm), side === 'left' ? 1 : -1))

/** Degrees the first two joints of a thumb turn about their bones at most, so that its flesh faces what it lies on. */
const ROLL = [45, 25, 0] as const

/**
 * The turns of a thumb's three joints with which its bones point there, one direction each. Its flesh turns to `faces` as
 * far as a thumb goes, so that the joints close towards what it lies on and not aside.
 */
export function thumbTo(figure: Figure, side: Side, bones: readonly Vec3[], faces: Vec3): [JointName, Quat][] {
  const { joints } = figure.skeleton
  const { palm } = handAxes(figure, side)
  const names = [1, 2, 3, 4].map((n) => `${side}_hand_thumb_${n}` as JointName)
  const rest = names.map((name) => joints.find((joint) => joint.name === name)!.rest)
  let before: Quat = IDENTITY
  return [0, 1, 2].map((n) => {
    const bone = unit(sub(rest[n + 1]!, rest[n]!))
    const to = bones[n]!
    let whole = times(between(turned(before, bone), to), before)
    const flesh = turned(whole, fleshOf(bone, palm, side))
    const roll = Math.atan2(dot(cross(flesh, faces), to), dot(flesh, faces) - dot(flesh, to) * dot(faces, to)) / RAD
    whole = times(about(to, clamp(roll, -ROLL[n]!, ROLL[n]!)), whole)
    const by = times(inverse(before), whole)
    before = whole
    return [names[n]!, by]
  })
}

/** Sets the fingers of one hand: a shape by its name, or finger by finger. */
export function shapeHand(figure: Figure, pose: Pose, side: Side, shape: HandShape | Fingers): void {
  const { joints } = figure.skeleton
  const fingers: Fingers = typeof shape === 'string' ? HAND_SHAPES[shape] : shape
  const index = (name: string) => joints.findIndex((joint) => joint.name === name)
  const { along, across, palm } = handAxes(figure, side)
  const inHand = ([a, c, p]: Vec3): Vec3 => unit(add(add(scaled(along, a), scaled(across, c)), scaled(palm, p)))
  for (const finger of FINGERS) {
    const given = fingers[finger] ?? 0
    const { bend, spread = 0 } = typeof given === 'number' ? { bend: [given, given, given] } : given
    const lean = clamp(spread, -1, 1)
    // How the joints before this one have turned the finger so far.
    let before: Quat = IDENTITY
    for (const n of [1, 2, 3] as const) {
      const name = `${side}_hand_${finger}_${n}` as JointName
      const at = index(name)
      const bone = unit(sub(joints[index(`${side}_hand_${finger}_${n + 1}`)]!.rest, joints[at]!.rest))
      const closed = clamp(bend[n - 1] ?? 0)
      const hinge = cross(bone, palm)
      let by: Quat
      // A hand whose joints lie in one place, or a finger that points into the palm, has nothing to turn about.
      if (length(hinge) < 1e-6) {
        by = IDENTITY
      } else if (finger === 'thumb') {
        // A thumb has no hinge to count degrees on: each bone goes a share of the way to where it points when closed.
        const held = towards(bone, inHand(THUMB[lean > 0 ? 'out' : 'in'][n - 1]!), Math.abs(lean))
        by = between(bone, turned(inverse(before), towards(held, inHand(THUMB.closed[n - 1]!), closed)))
      } else {
        by = about(hinge, closed * CLOSED[n - 1]!)
        if (n === 1 && lean) {
          // About the line the finger closes along; whichever way round takes its tip away from the middle finger.
          const pivot = cross(hinge, bone)
          const away = finger === 'ring' || finger === 'pinky' ? -1 : 1
          const way = dot(cross(pivot, bone), across) * away > 0 ? 1 : -1
          by = times(about(pivot, way * lean * LEAN[finger]), by)
        }
      }
      pose.turns.set(by, at * 4)
      before = times(before, by)
    }
  }
}
