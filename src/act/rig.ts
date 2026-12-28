import { inverse, length, sub, times, turned, unit } from '../figure/math.js'
import { standPose } from '../figure/pose.js'
import { turnOf } from '../figure/pose.js'
import type { Figure, JointName, Quat, Vec3 } from '../figure/types.js'
import { handJoints, type HandShape, shapeHand } from './gestures.js'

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
  shoulder: number
  arm: number
  elbow: number
  hand: number
  upper: number
  fore: number
  upperRest: Vec3
  foreRest: Vec3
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
}

export function rigOf(figure: Figure): Rig {
  const { joints } = figure.skeleton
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
    return {
      ...{ shoulder, arm: upper, elbow, hand },
      upper: length(bone(upper, elbow)),
      fore: length(bone(elbow, hand)),
      upperRest: unit(bone(upper, elbow)),
      foreRest: unit(bone(elbow, hand)),
    }
  }
  const hand = (side: Side) =>
    Object.fromEntries(
      (['open', 'relaxed', 'fist', 'point'] as const).map((shape) => {
        const pose = standPose(figure)
        shapeHand(figure, pose, side, shape)
        return [shape, handJoints(side).map((name) => [joint[name], turnOf(pose, joint[name])])]
      }),
    ) as Record<HandShape, [number, Quat][]>
  const legs = { left: leg('left'), right: leg('right') }
  const legLength = (legs.left.thigh + legs.left.shin + legs.right.thigh + legs.right.shin) / 2
  return {
    ...{ figure, joint, rest, offset, legs, legLength },
    parent: Int16Array.from(joints, ({ parent }) => parent),
    stand: standPose(figure).turns,
    arms: { left: arm('left'), right: arm('right') },
    hands: { left: hand('left'), right: hand('right') },
    scale: legLength / 0.8,
  }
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

  /** Where a joint is in the world. */
  place(j: number): Vec3 {
    const known = this.#place[j]
    if (known) return known
    const parent = this.#rig.parent[j]!
    let at = this.root
    if (parent >= 0) {
      const from = this.place(parent)
      const d = turned(this.world(parent), this.#rig.offset[j]!)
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
