import { times } from '../figure/math.js'
import { aim, bend, standPose, turn, turnOf } from '../figure/pose.js'
import type { Figure, JointName, Pose, Quat, Vec3 } from '../figure/types.js'
import { pitch, roll, smooth, yaw } from './math.js'
import type { Rig, Side } from './rig.js'

export type HandShape = 'open' | 'relaxed' | 'fist' | 'point'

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
  hands?: Partial<Record<Side, HandShape>>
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
const clapped = (at: number, apart: number): GestureKey => ({
  at,
  aims: {
    ...{ left_arm: [0.35, -0.75, 0.45], left_elbow: [-0.9 + apart, 0.42, 0.7] },
    ...{ right_arm: [-0.35, -0.75, 0.45], right_elbow: [0.9 - apart, 0.42, 0.7] },
  },
  hands: { left: 'open', right: 'open' },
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
      clapped(0.2, 0.35),
      clapped(0.3, 0),
      clapped(0.4, 0.35),
      clapped(0.5, 0),
      clapped(0.6, 0.35),
      clapped(0.7, 0),
      clapped(0.8, 0.35),
    ],
  },
} satisfies Record<string, Gesture>

export type GestureName = keyof typeof GESTURES
export const GESTURE_NAMES = Object.keys(GESTURES) as GestureName[]

/** A gesture worked out for one figure: for each key how each of its joints is turned against its parent. */
export interface Made {
  seconds: number
  repeat: boolean
  at: number[]
  joints: number[]
  /** For each key, a turn for each of `joints`. */
  turns: Quat[][]
  head: Vec3[]
}

const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const
const mirrorName = (name: string): JointName =>
  (name.startsWith('left_')
    ? `right_${name.slice(5)}`
    : name.startsWith('right_')
      ? `left_${name.slice(6)}`
      : name) as JointName
const child = (figure: Figure, name: JointName): JointName => {
  if (name.endsWith('_hand')) return `${name}_middle_1` as JointName
  const at = figure.skeleton.joints.findIndex((joint) => joint.name === name)
  return figure.skeleton.joints.find((joint) => joint.parent === at)!.name
}

/** Sets the fingers of one hand. */
export function shapeHand(figure: Figure, pose: Pose, side: Side, shape: HandShape): void {
  const index = (name: string) => figure.skeleton.joints.findIndex((joint) => joint.name === name)
  for (const finger of FINGERS) {
    const curl = shape === 'open' ? 0 : shape === 'relaxed' ? 12 : shape === 'point' && finger === 'index' ? 3 : 78
    for (const n of [1, 2, 3] as const) {
      const name = `${side}_hand_${finger}_${n}` as JointName
      pose.turns.set([0, 0, 0, 1], index(name) * 4)
      if (curl) bend(figure, pose, name, `${side}_hand_${finger}_${n + 1}` as JointName, [0, -1, 0.4], curl)
    }
  }
}

export const handJoints = (side: Side): JointName[] =>
  FINGERS.flatMap((finger) => [1, 2, 3].map((n) => `${side}_hand_${finger}_${n}` as JointName))

/** Works a gesture out for a figure, as it is or mirrored to the other hand. */
export function makeGesture(rig: Rig, gesture: Gesture, mirrored = false): Made {
  const { figure } = rig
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
    for (const [name, [x, y, z]] of Object.entries(key.turns ?? {})) {
      const by = times(yaw(mirrored ? -y : y), times(roll(mirrored ? -z : z), pitch(x)))
      turn(figure, pose, named(name), by)
    }
    for (const [name, shape] of Object.entries(key.hands ?? {})) shapeHand(figure, pose, side(name as Side), shape)
    return pose
  })
  const names = new Set<JointName>()
  for (const key of gesture.keys) {
    for (const name of [...Object.keys(key.aims ?? {}), ...Object.keys(key.turns ?? {})]) names.add(named(name))
    for (const name of Object.keys(key.hands ?? {}))
      for (const joint of handJoints(side(name as Side))) names.add(joint)
  }
  const joints = [...names].map((name) => rig.joint[name]).sort((a, b) => a - b)
  return {
    seconds: gesture.seconds,
    repeat: gesture.repeat ?? false,
    at: gesture.keys.map((key) => key.at),
    joints,
    turns: poses.map((pose) => joints.map((j) => turnOf(pose, j))),
    head: gesture.keys.map(({ head = [0, 0, 0] }) => (mirrored ? [head[0], -head[1], -head[2]] : head)),
  }
}

/** Where in a gesture a second is: how much of it shows (0 to 1), and between which keys. */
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
  const share = next === key ? 0 : smooth((u - made.at[key]!) / (made.at[next]! - made.at[key]!))
  const weight = Math.min(smooth(since / (rise || 1e-6)), smooth((seconds - since) / (fall || 1e-6)))
  return { weight, key, next, share }
}
