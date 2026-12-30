import { inverse, times, turned } from '../figure/math.js'
import { aim, standPose, turn, turnOf } from '../figure/pose.js'
import type { Figure, JointName, Pose, Quat, Vec3 } from '../figure/types.js'
import { type Fingers, handJoints, type HandShape, shapeHand } from './hands.js'
import { checkGesture } from './given.js'
import { type Ease, eased, pitch, roll, smooth, yaw } from './math.js'
import { type HandPlace, placeHand } from './reach.js'
import type { Arm, Rig, Side } from './rig.js'
import { followed } from './shoulders.js'

/** A gesture at one moment. Directions are the person's own: x to their left, y up, z forward. */
export interface GestureKey {
  /** Share of the gesture's time, 0 to 1. */
  at: number
  /** Where the bone from a joint points. */
  aims?: Partial<Record<JointName, Vec3>>
  /** Degrees about x, y and z on top, under the parent. */
  turns?: Partial<Record<JointName, Vec3>>
  /** The head: degrees down, to their left, and tilted to their left. */
  head?: Vec3
  /** Where a hand is: the arm bends to put it there. In place of `aims` for that arm. */
  reach?: Partial<Record<Side, HandPlace>>
  /** A shape of the hand by its name (`HAND_SHAPES`), or finger by finger. */
  hands?: Partial<Record<Side, HandShape | Fingers>>
  /** How the body travels from this key to the next one (`EASES`); `smooth` without: slow at both ends. */
  ease?: Ease
}

/**
 * A gesture as data: seconds, joints, turns. Before the first key and after the last the body comes from and goes
 * back to what it does anyway. With `repeat`, a longer time repeats what is between the first and last key (a wave
 * goes on); without, that part is held longer.
 */
export interface Gesture {
  seconds: number
  keys: GestureKey[]
  repeat?: boolean
}

const WAVE_UP: Vec3 = [-0.8, 0.12, 0.35]
const waved = (at: number, x: number): GestureKey => ({
  at,
  aims: { right_arm: WAVE_UP, right_elbow: [x, 1, 0.25], right_hand: [x * 1.3, 1, 0.2] },
  hands: { right: 'open' },
})
/** Both hands before the chest, palms to each other, so many metres apart. */
const clapped = (at: number, apart: number): GestureKey => ({
  at,
  // The hands meet at speed and part at speed.
  ease: apart > 0 ? 'in' : 'out',
  reach: {
    left: { at: [0.02 + apart / 2, 0.05, 0.3], fingers: [0, 0.5, 1], palm: [-1, 0, 0] },
    right: { at: [-0.02 - apart / 2, 0.05, 0.3], fingers: [0, 0.5, 1], palm: [1, 0, 0] },
  },
  hands: { left: 'open', right: 'open' },
})
/** A flat hand held out before the shoulder, the palm forward. */
const halted = (at: number, ease?: Ease): GestureKey => ({
  at,
  reach: { right: { at: [-0.2, 0.17, 0.36], fingers: [0, 1, 0.15], palm: [0, 0, 1], elbow: [-0.35, -0.8, -0.5] } },
  hands: { right: 'open' },
  ...(ease && { ease }),
})

/** With the right hand where one hand does it; `hand: 'left'` mirrors them. */
export const GESTURES = {
  wave: {
    seconds: 2.4,
    repeat: true,
    keys: [waved(0.25, -0.45), waved(0.38, 0.2), waved(0.51, -0.45), waved(0.64, 0.2), waved(0.77, -0.45)],
  },
  nod: {
    seconds: 1.3,
    repeat: true,
    keys: [
      { at: 0.2, head: [13, 0, 0] },
      { at: 0.45, head: [-3, 0, 0] },
      { at: 0.7, head: [10, 0, 0] },
    ],
  },
  no: {
    seconds: 1.6,
    repeat: true,
    keys: [
      { at: 0.18, head: [0, 17, 0] },
      { at: 0.4, head: [0, -17, 0] },
      { at: 0.62, head: [0, 14, 0] },
      { at: 0.82, head: [0, -8, 0] },
    ],
  },
  shrug: {
    seconds: 1.7,
    keys: [0.35, 0.7].map((at) => ({
      at,
      aims: {
        ...{ left_arm: [0.3, -0.92, 0.1], left_elbow: [0.75, -0.2, 0.62] },
        ...{ right_arm: [-0.3, -0.92, 0.1], right_elbow: [-0.75, -0.2, 0.62] },
      },
      turns: { left_shoulder: [0, 0, 15], right_shoulder: [0, 0, -15] },
      head: [0, 0, 7],
      hands: { left: 'open', right: 'open' },
    })),
  },
  clap: {
    seconds: 2.2,
    repeat: true,
    keys: [
      clapped(0.2, 0.2),
      clapped(0.3, 0),
      clapped(0.4, 0.2),
      clapped(0.5, 0),
      clapped(0.6, 0.2),
      clapped(0.7, 0),
      clapped(0.8, 0.2),
    ],
  },
  /** A hand that says: no further. It comes up fast and stays. */
  stop: { seconds: 2, keys: [halted(0.18, 'out'), halted(0.3), halted(0.75)] },
} satisfies Record<string, Gesture>

export type GestureName = keyof typeof GESTURES
export const GESTURE_NAMES = Object.keys(GESTURES) as GestureName[]

/**
 * A gesture worked out for one figure: for each key how each of its joints is turned against its parent, without what
 * the arms do to the shoulders. An actor adds that.
 */
export interface Made {
  seconds: number
  repeat: boolean
  at: number[]
  /** For each key, how the way to the next one is travelled. */
  ease: Ease[]
  joints: number[]
  /** For each key, a turn for each of `joints`. */
  turns: Quat[][]
  head: Vec3[]
}

const mirrorName = (name: string): JointName =>
  (name.startsWith('left_')
    ? `right_${name.slice(5)}`
    : name.startsWith('right_')
      ? `left_${name.slice(6)}`
      : name) as JointName
const hasChild = (figure: Figure, name: string): boolean => {
  const at = figure.skeleton.joints.findIndex((joint) => joint.name === name)
  return figure.skeleton.joints.some((joint) => joint.parent === at)
}
const child = (figure: Figure, name: JointName): JointName => {
  if (name.endsWith('_hand')) return `${name}_middle_1` as JointName
  const at = figure.skeleton.joints.findIndex((joint) => joint.name === name)
  return figure.skeleton.joints.find((joint) => joint.parent === at)!.name
}

const ARM = /^(left|right)_(shoulder|arm|elbow|hand)/
const onArm = (name: JointName | undefined): boolean => name !== undefined && ARM.test(name)

/** A shoulder goes along with its arm (`Body`): one that is aimed is turned back by as much, so that it points there after all. */
function asAimed(arm: Arm, pose: Pose): void {
  const shoulder = turnOf(pose, arm.shoulder)
  const upper = times(shoulder, turnOf(pose, arm.arm))
  const own = times(inverse(followed(arm, turned(upper, arm.upperRest))), shoulder)
  pose.turns.set(own, arm.shoulder * 4)
  pose.turns.set(times(inverse(own), upper), arm.arm * 4)
}

/** Works a gesture out for a figure, as it is or mirrored to the other hand. */
export function makeGesture(rig: Rig, gesture: Gesture, mirrored = false): Made {
  const { figure } = rig
  const wrong = checkGesture(gesture)
  if (wrong.length) throw new Error(`This gesture can not be made:\n- ${wrong.slice(0, 6).join('\n- ')}`)
  for (const key of gesture.keys) {
    const leaf = Object.keys(key.aims ?? {}).find((name) => !name.endsWith('_hand') && !hasChild(figure, name))
    if (leaf)
      throw new Error(
        `This gesture can not be made:\n- aims.${leaf}: nothing hangs on that joint, so it points nowhere. Aim the joint before it, or use turns`,
      )
  }
  const flip = (v: Vec3): Vec3 => (mirrored ? [-v[0], v[1], v[2]] : v)
  const named = (name: string): JointName => (mirrored ? mirrorName(name) : (name as JointName))
  const side = (name: Side): Side => (mirrored ? (name === 'left' ? 'right' : 'left') : name)
  const poses = gesture.keys.map((key) => {
    const pose = standPose(figure)
    const aims = Object.entries(key.aims ?? {}).map(([name, to]) => [named(name), flip(to)] as const)
    // Parents first: a forearm is aimed under an upper arm that is aimed already.
    aims.sort((a, b) => rig.joint[a[0]] - rig.joint[b[0]])
    for (const [name, to] of aims) {
      pose.turns.set([0, 0, 0, 1], rig.joint[name] * 4)
      aim(figure, pose, name, child(figure, name), to)
    }
    const aimed = Object.values(rig.arms).filter((arm) => aims.some(([name]) => rig.joint[name] === arm.shoulder))
    // An arm that reaches starts at that shoulder; one that does not may be turned yet.
    const reaching = Object.keys(key.reach ?? {}).map((name) => side(name as Side))
    for (const arm of aimed) if (reaching.includes(arm.side)) asAimed(arm, pose)
    // The arm that is nearer to the body first: the other hand may be put on it.
    const reaches = Object.entries(key.reach ?? {}).map(([name, place]) => [side(name as Side), place] as const)
    reaches.sort(([, a], [, b]) => Number(onArm(a.from)) - Number(onArm(b.from)))
    for (const [hand, place] of reaches) {
      placeHand(rig, pose, hand, {
        ...place,
        at: flip(place.at),
        ...(place.from && { from: named(place.from) }),
        ...(place.fingers && { fingers: flip(place.fingers) }),
        ...(place.palm && { palm: flip(place.palm) }),
        ...(place.elbow && { elbow: flip(place.elbow) }),
      })
    }
    for (const [name, [x, y, z]] of Object.entries(key.turns ?? {})) {
      const by = times(yaw(mirrored ? -y : y), times(roll(mirrored ? -z : z), pitch(x)))
      turn(figure, pose, named(name), by)
    }
    for (const arm of aimed) if (!reaching.includes(arm.side)) asAimed(arm, pose)
    for (const [name, shape] of Object.entries(key.hands ?? {})) shapeHand(figure, pose, side(name as Side), shape)
    return pose
  })
  const names = new Set<JointName>()
  for (const key of gesture.keys) {
    for (const name of [...Object.keys(key.aims ?? {}), ...Object.keys(key.turns ?? {})]) names.add(named(name))
    for (const name of Object.keys(key.reach ?? {})) {
      for (const part of ['arm', 'elbow', 'hand']) names.add(`${side(name as Side)}_${part}` as JointName)
    }
    for (const name of Object.keys(key.hands ?? {}))
      for (const joint of handJoints(side(name as Side))) names.add(joint)
  }
  const joints = [...names].map((name) => rig.joint[name]).sort((a, b) => a - b)
  return {
    seconds: gesture.seconds,
    repeat: gesture.repeat ?? false,
    at: gesture.keys.map((key) => key.at),
    ease: gesture.keys.map(({ ease = 'smooth' }) => ease),
    joints,
    turns: poses.map((pose) => joints.map((j) => turnOf(pose, j))),
    head: gesture.keys.map(({ head = [0, 0, 0] }) => (mirrored ? [head[0], -head[1], -head[2]] : head)),
  }
}

/**
 * Where in a gesture a second is: how much of it shows (0 to 1), and between which keys. `share` is how far from the
 * one to the next, below 0 or above 1 where an ease winds up or goes past.
 */
export function gestureAt(
  made: Made,
  since: number,
  seconds: number,
): { weight: number; key: number; next: number; share: number } {
  const first = made.at[0]!
  const last = made.at.at(-1)!
  const squeeze = Math.min(1, seconds / made.seconds)
  const rise = first * made.seconds * squeeze
  const fall = (1 - last) * made.seconds * squeeze
  const middle = Math.max(1e-6, seconds - rise - fall)
  const natural = Math.max(1e-6, (last - first) * made.seconds)
  let u: number
  if (since <= rise) u = first
  else if (since >= seconds - fall) u = last
  else if (made.repeat && middle > natural) u = first + (last - first) * (((since - rise) % natural) / natural)
  else u = first + ((last - first) * (since - rise)) / middle
  let key = 0
  while (key + 2 < made.at.length && made.at[key + 1]! <= u) key++
  const next = Math.min(key + 1, made.at.length - 1)
  const share = next === key ? 0 : eased(made.ease[key]!, (u - made.at[key]!) / (made.at[next]! - made.at[key]!))
  const weight = Math.min(smooth(since / (rise || 1e-6)), smooth((seconds - since) / (fall || 1e-6)))
  return { weight, key, next, share }
}
