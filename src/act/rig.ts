import { jointProblems } from '../figure/check.js'
import { add, inverse, length, sub, times, turned, unit } from '../figure/math.js'
import { standPose } from '../figure/pose.js'
import { turnOf } from '../figure/pose.js'
import type { Figure, JointName, Quat, Vec3 } from '../figure/types.js'
import { clamp } from './math.js'
import { followed, type Shoulder, shoulderBy } from './shoulders.js'
import { HAND_SHAPE_NAMES, handJoints, type HandShape, shapeHand } from './hands.js'

export type Side = 'left' | 'right'
export const SIDES: readonly Side[] = ['left', 'right']

export interface Leg {
  hip: number
  knee: number
  foot: number
  toe: number
  /** Lengths of thigh and shin, and where they point at rest. */
  thigh: number
  shin: number
  thighRest: Vec3
  shinRest: Vec3
  /** From the ankle to the joint of the toes and to the back of the heel on the floor, as the foot stands at rest. */
  toeFrom: Vec3
  heelFrom: Vec3
  /** Height of the ankle over the floor when the foot stands. */
  ankle: number
}

export interface Arm {
  side: Side
  shoulder: number
  arm: number
  elbow: number
  hand: number
  upper: number
  fore: number
  upperRest: Vec3
  foreRest: Vec3
  /** Where its joint is for an arm as this one was grown: the shoulder is turned by how far it is from there. */
  grown: Shoulder
}

/** What acting needs to know of a figure, worked out once. */
export interface Rig {
  figure: Figure
  joint: Record<JointName, number>
  parent: Int16Array
  /** Each joint's place at rest, and against its parent. */
  rest: Vec3[]
  offset: Vec3[]
  /** The turns of standing at ease: arms hanging, fingers a little bent. */
  stand: Float32Array
  legs: Record<Side, Leg>
  arms: Record<Side, Arm>
  /** The fingers of each hand in each of its shapes: a joint and its turn. */
  hands: Record<Side, Record<HandShape, [joint: number, turn: Quat][]>>
  /** Both legs' length against a leg of 0.8 m: lengths of a walk follow it. */
  scale: number
  legLength: number
  /** From the joints of the hips down to what they sit on. */
  seat: number
  /** 0: sitting, the hands lie on the thighs; 1: the arms are too short for that and rest beside the hips. */
  beside: number
}

/** Half of how thick a thigh is, and where a hand lies on it: how far to the knee, and in thicknesses over it and out. */
export const thighOf = ({ measures }: Figure): number => measures.thigh / (2 * Math.PI)
export const ON_THIGH = { along: 0.55, over: 0.75, out: 0.45 }

export function rigOf(figure: Figure): Rig {
  const { joints } = figure.skeleton
  const [wrong] = jointProblems(figure.skeleton)
  // A joint that is not there would be turned all the same, at the place of the first one: the hips.
  if (wrong) {
    throw new Error(
      `${figure.name ?? 'This figure'} can not act: ${wrong.message}. checkFigure(figure) says all that is wrong with a figure`,
    )
  }
  const joint = Object.fromEntries(joints.map(({ name }, j) => [name, j])) as Record<JointName, number>
  const rest = joints.map(({ rest }) => rest)
  const offset = joints.map(({ rest, parent }) => (parent < 0 ? rest : sub(rest, joints[parent]!.rest)))
  const bone = (from: number, to: number) => sub(rest[to]!, rest[from]!)
  const leg = (side: Side): Leg => {
    const [hip, knee, foot, toe] = [`${side}_leg`, `${side}_knee`, `${side}_foot`, `${side}_toe_base`].map(
      (name) => joint[name as JointName],
    ) as [number, number, number, number]
    const ankle = rest[foot]![1]
    return {
      ...{ hip, knee, foot, toe, ankle },
      thigh: length(bone(hip, knee)),
      shin: length(bone(knee, foot)),
      thighRest: unit(bone(hip, knee)),
      shinRest: unit(bone(knee, foot)),
      toeFrom: bone(foot, toe),
      heelFrom: [0, -ankle, -0.4 * length(bone(foot, toe))],
    }
  }
  const arm = (side: Side): Arm => {
    const [shoulder, upper, elbow, hand] = [`${side}_shoulder`, `${side}_arm`, `${side}_elbow`, `${side}_hand`].map(
      (name) => joint[name as JointName],
    ) as [number, number, number, number]
    const [x, y, z] = unit(bone(upper, elbow))
    return {
      ...{ side, shoulder, arm: upper, elbow, hand },
      upper: length(bone(upper, elbow)),
      fore: length(bone(elbow, hand)),
      upperRest: [x, y, z],
      foreRest: unit(bone(elbow, hand)),
      grown: shoulderBy([side === 'left' ? x : -x, y, z]),
    }
  }
  const hand = (side: Side) =>
    Object.fromEntries(
      HAND_SHAPE_NAMES.map((shape) => {
        const pose = standPose(figure)
        shapeHand(figure, pose, side, shape)
        return [shape, handJoints(side).map((name) => [joint[name], turnOf(pose, joint[name])])]
      }),
    ) as Record<HandShape, [number, Quat][]>
  const legs = { left: leg('left'), right: leg('right') }
  const legLength = (legs.left.thigh + legs.left.shin + legs.right.thigh + legs.right.shin) / 2
  const scale = legLength / 0.8
  const arms = { left: arm('left'), right: arm('right') }
  /** How far a hand on the thigh is from the shoulder of somebody who sits upright, against the arm's length. */
  const stretch = (side: Side): number => {
    const from = sub(rest[arms[side].arm]!, rest[legs[side].hip]!)
    const thick = thighOf(figure)
    const out = (side === 'left' ? 1 : -1) * ON_THIGH.out * thick
    return (
      length(sub(from, [out, ON_THIGH.over * thick + 0.03, ON_THIGH.along * legs[side].thigh])) /
      (arms[side].upper + arms[side].fore)
    )
  }
  return {
    ...{ figure, joint, rest, offset, legs, arms, legLength, scale },
    parent: Int16Array.from(joints, ({ parent }) => parent),
    stand: standPose(figure).turns,
    hands: { left: hand('left'), right: hand('right') },
    seat: figure.measures.seat ?? 0.085 * scale,
    // Arms that are only a little short of that are held out to the thigh all the same.
    beside: clamp((Math.max(stretch('left'), stretch('right')) - 1.06) / 0.06),
  }
}

/** How high a seat is that nobody gave a height: for a figure that says its `seat`, one its thighs lie level on. */
export function seatHeight({ figure, rest, legs, seat, scale }: Rig): number {
  if (figure.measures.seat === undefined) return 0.45 * scale
  const knee = rest[legs.left.knee]![1]
  // However thick the thighs are, it is a seat and not a hole.
  return Math.max(knee - seat, 0.25 * knee)
}

/** A pose while it is made: turns against the parent, and on demand where each joint is and how it stands in the world. */
export class Frame {
  readonly turns: Float32Array
  root: Vec3 = [0, 0, 0]
  readonly #rig: Rig
  readonly #world: (Quat | undefined)[]
  readonly #place: (Vec3 | undefined)[]

  constructor(rig: Rig) {
    this.#rig = rig
    this.turns = Float32Array.from(rig.stand)
    this.#world = Array.from({ length: rig.rest.length })
    this.#place = Array.from({ length: rig.rest.length })
  }

  get(j: number): Quat {
    const { turns } = this
    return [turns[j * 4]!, turns[j * 4 + 1]!, turns[j * 4 + 2]!, turns[j * 4 + 3]!]
  }

  /** Sets a joint's turn against its parent. */
  set(j: number, q: Quat): void {
    this.turns.set(q, j * 4)
    // Joints come parents first: what hangs on this one is behind it.
    this.#world.fill(undefined, j)
    this.#place.fill(undefined, j)
  }

  /** How a joint stands in the world. */
  world(j: number): Quat {
    const known = this.#world[j]
    if (known) return known
    const parent = this.#rig.parent[j]!
    const q = parent < 0 ? this.get(j) : times(this.world(parent), this.get(j))
    this.#world[j] = q
    return q
  }

  /** How that stands in the world which a joint is carried along by. */
  protected carries(j: number): Quat {
    return this.world(this.#rig.parent[j]!)
  }

  /** Where a joint is in the world. */
  place(j: number): Vec3 {
    const known = this.#place[j]
    if (known) return known
    const parent = this.#rig.parent[j]!
    let at = this.root
    if (parent >= 0) {
      const from = this.place(parent)
      const d = turned(this.carries(j), this.#rig.offset[j]!)
      at = [from[0] + d[0], from[1] + d[1], from[2] + d[2]]
    }
    this.#place[j] = at
    return at
  }

  /** Sets a joint so that it stands in the world as given. */
  stand(j: number, world: Quat): void {
    const parent = this.#rig.parent[j]!
    this.set(j, parent < 0 ? world : times(inverse(this.world(parent)), world))
  }

  /** Turns a joint by `by`, a turn in the axes of `body` (how something stands in the world, the chest say). */
  turnIn(j: number, body: Quat, by: Quat): void {
    this.stand(j, times(times(times(body, by), inverse(body)), this.world(j)))
  }

  parentOf(j: number): number {
    return this.#rig.parent[j]!
  }

  /** Puts the hips somewhere. */
  move(root: Vec3): void {
    this.root = root
    this.#place.fill(undefined)
  }
}

/**
 * A pose while orders make it, whose shoulders go along with the arms: up and back as an upper arm is raised. This is the
 * only place where they do. Whatever turns a shoulder or an arm knows nothing of it: the shoulder has the turn that manner,
 * breath or a gesture gave it, the arm points in the world where it was told to, and only its start moves.
 */
export class Body extends Frame {
  readonly #rig: Rig

  constructor(rig: Rig) {
    super(rig)
    this.#rig = rig
  }

  /** How a shoulder stands in the world for an arm that points along `way` there. */
  #led(arm: Arm, way: Vec3): Quat {
    const chest = this.world(this.parentOf(arm.shoulder))
    return times(times(chest, followed(arm, turned(inverse(chest), way))), this.get(arm.shoulder))
  }

  protected override carries(j: number): Quat {
    const arm = Object.values(this.#rig.arms).find((arm) => arm.arm === j)
    return arm ? this.#led(arm, turned(this.world(j), arm.upperRest)) : super.carries(j)
  }

  /** Where an arm would start if it pointed along `way`. */
  startOf(arm: Arm, way: Vec3): Vec3 {
    return add(this.place(arm.shoulder), turned(this.#led(arm, way), this.#rig.offset[arm.arm]!))
  }

  /** The turns to be shown, with what the arms do to the shoulders in them. */
  shown(): Float32Array {
    const turns = Float32Array.from(this.turns)
    for (const arm of Object.values(this.#rig.arms)) {
      const own = this.get(arm.shoulder)
      const upper = times(own, this.get(arm.arm))
      const led = times(followed(arm, turned(upper, arm.upperRest)), own)
      turns.set(led, arm.shoulder * 4)
      turns.set(times(inverse(led), upper), arm.arm * 4)
    }
    return turns
  }
}
