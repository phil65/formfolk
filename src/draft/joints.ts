/** The joints of a draft, all 64 by their names: an actor turns fingers too, though a mitten has none. */
import { add, scaled, sub, times, turned, unit } from '../figure/math.js'
import type { Drape, DrapeLine, JointName, Quat, Skeleton, SkinJoint, Vec3 } from '../figure/types.js'
import { JOINTS } from '../model/names.js'
import type { Hang } from './mesh.js'
import { type Head, wayTo } from './surfaces.js'
import { around, smooth } from './tools.js'
import type { Base, BonesDraft, Draft, Joints, On } from './types.js'

/** What each joint hangs on, without its side. */
const HANGS_ON: Record<string, string> = {
  ...{ spine_1: 'hips', spine_2: 'spine_1', spine_3: 'spine_2', neck: 'spine_3', head: 'neck', eye: 'head' },
  ...{ shoulder: 'spine_3', arm: 'shoulder', elbow: 'arm', hand: 'elbow' },
  ...{ leg: 'hips', knee: 'leg', foot: 'knee', toe_base: 'foot' },
}
const SIDE = /^(left|right)_/

function parentOf(name: string): number {
  const [side = ''] = SIDE.exec(name) ?? []
  const own = name.slice(side.length)
  const [, finger, n] = /^(hand_\w+_)(\d)$/.exec(own) ?? []
  const on = finger ? (n === '1' ? 'hand' : `${finger}${Number(n) - 1}`) : HANGS_ON[own]
  // Those in the middle have no side: -1 for the hips, which hang on nothing.
  return Math.max(JOINTS.indexOf(`${side}${on}` as JointName), JOINTS.indexOf(on as JointName))
}

const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky']
/** Arms point 45° down in the A-pose. */
const DOWN: Vec3 = [Math.SQRT1_2, -Math.SQRT1_2, 0]

/** What each proportion is on a grown person, as a share of the height. */
const GROWN = {
  ...{ hip: 0.52, hipWidth: 0.1, shoulder: 0.83, shoulderWidth: 0.21, arm: 0.3, hand: 0.05, ankle: 0.045, foot: 0.08 },
}
export type Lengths = Record<keyof typeof GROWN | 'height', number>

export function lengthsOf({ height, bones = {} }: Pick<Draft, 'height' | 'bones'>): Lengths {
  const said = Object.entries(GROWN).map(([name, share]) => [name, bones[name as keyof typeof GROWN] ?? share * height])
  return { ...(Object.fromEntries(said) as Lengths), height }
}

/** Where each joint of the left side and the middle is, barefoot. The right side mirrors it. */
function placesOf(s: Lengths, head: Head, eye: Vec3): Map<string, Vec3> {
  const trunk = s.shoulder - s.hip
  const side = s.hipWidth / 2
  const arm: Vec3 = [s.shoulderWidth / 2, s.shoulder - 0.04 * s.height, 0]
  const hand = add(arm, scaled(DOWN, s.arm))
  const places = new Map<string, Vec3>([
    ['hips', [0, s.hip + 0.015 * s.height, 0]],
    ['spine_1', [0, s.hip + 0.2 * trunk, 0]],
    ['spine_2', [0, s.hip + 0.42 * trunk, 0]],
    ['spine_3', [0, s.hip + 0.66 * trunk, 0]],
    ['neck', [0, s.shoulder - 0.01 * s.height, 0]],
    // The head nods about a place inside it: about its chin it would dive into the trunk.
    ['head', [0, head.middle - 0.72 * head.half, -0.05 * head.draft.deep]],
    ['eye', eye],
    ['shoulder', [0.3 * arm[0], arm[1], 0]],
    ['arm', arm],
    ['elbow', add(arm, scaled(DOWN, 0.5 * s.arm))],
    ['hand', hand],
    ['leg', [side, s.hip, 0]],
    ['knee', [side, (s.hip + s.ankle) / 2, 0]],
    ['foot', [side, s.ankle, 0]],
    ['toe_base', [side, 0.35 * s.ankle, s.foot]],
  ])
  FINGERS.forEach((finger, i) => {
    const thumb = i === 0
    for (const n of [1, 2, 3, 4]) {
      const along = (thumb ? 0.5 : 0.8) + (thumb ? 0.3 : 0.4) * (n - 1)
      const beside = thumb ? 0.6 + 0.12 * n : 0.45 - 0.3 * (i - 1)
      places.set(`hand_${finger}_${n}`, add(hand, add(scaled(DOWN, along * s.hand), [0, 0, beside * s.hand])))
    }
  })
  return places
}

/** The same joint on the other side; one in the middle is its own. */
export const across = (name: JointName): JointName =>
  name.replace(SIDE, (side) => (side === 'left_' ? 'right_' : 'left_')) as JointName

/** The joint that carries another; none for the hips. */
export const carriedBy = (name: string): JointName | undefined => JOINTS[parentOf(name)]

/** What something hangs on that only says where it is. */
export function onOfBase(base: Base | undefined): On {
  if (base === undefined) return 'trunk'
  if (typeof base === 'string') return base
  if (!('between' in base)) return 'head'
  const [from, to] = base.between
  if (carriedBy(to) === from || base.share <= 0) return from
  return base.share >= 1 ? to : { [from]: 1 - base.share, [to]: base.share }
}

/** What a form is measured in: a place, and how its axes are turned. */
export interface Frame {
  at: Vec3
  turn: Quat
}
const STRAIGHT: Quat = [0, 0, 0, 1]
/** A turn by degrees about x, then y, then z, with the same digits in every engine. */
export function turnBy([x, y, z]: Vec3): Quat {
  const [[cx, sx], [cy, sy], [cz, sz]] = [around(x / 720), around(y / 720), around(z / 720)]
  return times([0, 0, sz, cz], times([0, sy, 0, cy], [sx, 0, 0, cx]))
}
export const placed = ({ at, turn }: Frame, place: Vec3): Vec3 => add(at, turned(turn, place))
/** The arm's own joints: on them a form is written as on an arm that hangs straight down. */
const ON_AN_ARM = /^(left|right)_(arm|elbow|hand)/

const TRUNK = ['hips', 'spine_1', 'spine_2', 'spine_3'] as const

/** The joints and, as the forms ask for them, those that move vertices. */
export class Bones {
  readonly skeleton: Skeleton
  readonly #bones = new Map<string, number>()
  readonly #places: Map<string, Vec3>

  readonly #given: BonesDraft['places']
  /** The joints of free cloth above the knees, those of skirts and those of tails; `z`: above 0 in front. */
  readonly free: Record<'cloth' | 'tail', { bone: number; z: number }[]> = { cloth: [], tail: [] }

  constructor(
    readonly sizes: Lengths,
    readonly head: Head,
    eye: Vec3,
    given: BonesDraft['places'] = {},
  ) {
    this.#places = placesOf(sizes, head, eye)
    this.#given = given
    const joints = JOINTS.map((name) => ({
      name,
      parent: parentOf(name),
      rest: this.at(name),
      axis: [0, 1, 0] as Vec3,
    }))
    // The way to the next joint is what a joint twists about.
    joints.forEach((joint, j) => {
      const next = joints.find(({ parent }) => parent === j) ?? joints[joint.parent]!
      const way = unit(sub(next.rest, joint.rest))
      joint.axis = next === joints[joint.parent] ? scaled(way, -1) : way
    })
    this.skeleton = { joints, skinning: [] }
  }

  at(name: JointName): Vec3 {
    const [own, other] = [this.#given?.[name], this.#given?.[across(name)]]
    if (own) return own
    if (other) return [-other[0], other[1], other[2]]
    const [x, y, z] = this.#places.get(name.replace(SIDE, ''))!
    return [name.startsWith('right_') ? -x : x, y, z]
  }

  #add(key: string, joint: SkinJoint): number {
    const { skinning } = this.skeleton
    this.#bones.set(key, skinning.length)
    return skinning.push(joint) - 1
  }

  /** The skinning joint that moves vertices with a joint. */
  bone(name: JointName): number {
    return this.#bones.get(name) ?? this.#add(name, { follows: JOINTS.indexOf(name), driver: -1, fraction: 0 })
  }

  /** What a place on the trunk follows, by its height. */
  trunk(y: number): Hang {
    const above = TRUNK.findIndex((name) => this.at(name)[1] > y)
    if (above === 0) return [[this.bone('hips'), 1]]
    if (above < 0) return [[this.bone('spine_3'), 1]]
    const [low, high] = [TRUNK[above - 1]!, TRUNK[above]!]
    const share = smooth(y, this.at(low)[1], this.at(high)[1])
    return [
      [this.bone(low), 1 - share],
      [this.bone(high), share],
    ]
  }

  /**
   * Free cloth on one side of the legs, above the knees or below them: it lies over the leg furthest out there. A tail
   * does so in front only: at the sides and behind it hangs from the hips when the legs go forward.
   */
  #drape(k: number, shin: boolean, tail: boolean): number {
    const key = `${tail ? 'tail' : 'cloth'} ${k} ${shin}`
    const known = this.#bones.get(key)
    if (known !== undefined) return known
    const on = shin ? this.#drape(k, false, tail) : -1
    const [x, z] = AROUND[k]!
    const back = z < 0
    const j = (name: string) => JOINTS.indexOf(name as JointName)
    const line = (from: string, to: string, by: string, less = 0): DrapeLine[] =>
      ['left', 'right'].map((side) => ({
        from: j(`${side}_${from}`),
        to: j(`${side}_${to}`),
        by: j(`${side}_${by}`),
        less,
      }))
    const spans = back ? line('leg', 'foot', 'foot', 0.06 * this.sizes.height) : []
    const lines = shin
      ? [...line('knee', 'foot', back ? 'knee' : 'foot'), ...spans]
      : [...line('leg', 'knee', 'knee'), ...spans]
    const [ax, ay, az] = this.at(shin ? 'left_knee' : 'left_leg')
    const far = Math.sqrt(x * x + z * z)
    const drape: Drape = {
      ...{ rest: [x * ax, ay, az] as Vec3, toward: [x / far, 0, z / far] as Vec3, lines, on },
      ...(tail && z <= 0 && { never: [0, 0, 1] as Vec3 }),
      ...(!tail && shin && back && { never: [0, 0, 1] as Vec3 }),
      ...(!tail && shin && z > 0 && { never: [0, 0, -1] as Vec3 }),
    }
    const made = this.#add(key, { follows: j('hips'), driver: -1, fraction: 0, drape })
    if (!shin) this.free[tail ? 'tail' : 'cloth'].push({ bone: made, z })
    return made
  }

  /** What cloth around the legs follows at a place: the trunk above them, free cloth below. */
  cloth([x, y, z]: Vec3, tail = false): Hang {
    const free = smooth(this.sizes.hip + 0.02 * this.sizes.height - y, 0, 0.05 * this.sizes.height)
    const held = this.trunk(y)
    if (free === 0) return held
    const legAt = this.sizes.hipWidth / 2
    const left = x >= 0
    const front = z >= 0
    const side = 1 - smooth(Math.abs(z), 0, 0.6 * legAt)
    const own = smooth(0.5 + Math.abs(x) / (1.4 * legAt))
    const shin = smooth(this.at('left_knee')[1] - y, -0.03 * this.sizes.height, 0.03 * this.sizes.height)
    const sides: [number, number][] = [
      [left ? 1 : 4, side],
      [front ? (left ? 0 : 5) : left ? 2 : 3, (1 - side) * own],
      [front ? (left ? 5 : 0) : left ? 3 : 2, (1 - side) * (1 - own)],
    ]
    return [
      ...held.map(([bone, share]) => [bone, share * (1 - free)] as const),
      ...sides.flatMap(([k, share]) =>
        share === 0
          ? []
          : [
              [this.#drape(k, false, tail), free * share * (1 - shin)] as const,
              ...(shin > 0 ? [[this.#drape(k, true, tail), free * share * shin] as const] : []),
            ],
      ),
    ]
  }

  /** Joints by name with their shares. */
  joints(joints: Joints, share = 1): Hang {
    if (typeof joints === 'string') return [[this.bone(joints), share]]
    const entries = Object.entries(joints) as [JointName, number][]
    const sum = entries.reduce((total, [, one]) => total + one, 0)
    return entries.map(([name, one]) => [this.bone(name), (share * one) / sum] as const)
  }

  /** What each place of a form follows. */
  hang(on: On, frame: Frame): (at: Vec3) => Hang {
    if (on === 'trunk') return ([, y]) => this.trunk(y)
    if (on === 'cloth' || on === 'tail') return (at) => this.cloth(at, on === 'tail')
    if (typeof on === 'string' || !('stops' in on)) {
      const all = this.joints(on as Joints)
      return () => all
    }
    const axis = turned(frame.turn, [Number(on.axis === 'x'), Number(on.axis === 'y'), Number(on.axis === 'z')])
    const stops = [...(on.stops as [number, Joints][])].sort((a, b) => a[0] - b[0])
    return (at) => {
      const [x, y, z] = sub(at, frame.at)
      const along = x * axis[0] + y * axis[1] + z * axis[2]
      const next = stops.findIndex(([place]) => place >= along)
      if (next <= 0) return this.joints(stops[next === 0 ? 0 : stops.length - 1]![1])
      const [low, high] = [stops[next - 1]!, stops[next]!]
      const share = smooth(along, low[0], high[0])
      return [...this.joints(low[1], 1 - share), ...this.joints(high[1], share)]
    }
  }

  /** Where a form is measured from. */
  frame(base: Base | undefined): Frame {
    if (base === undefined) return { at: [0, 0, 0], turn: STRAIGHT }
    if (typeof base !== 'string' && 'between' in base) {
      const [from, to] = base.between
      const [a, b] = [this.at(from), this.at(to)]
      return { at: add(a, scaled(sub(b, a), base.share)), turn: this.frame(from).turn }
    }
    if (typeof base !== 'string') {
      const way = wayTo(base.turn, base.high)
      return { at: add(this.head.at(way), scaled(this.head.out(way), base.over ?? 0)), turn: STRAIGHT }
    }
    const arm = ON_AN_ARM.exec(base)
    return { at: this.at(base), turn: arm ? turnBy([0, 0, arm[1] === 'left' ? 45 : -45]) : STRAIGHT }
  }
}

/** The six directions of free cloth, x and z: front left, left, back left, back right, right, front right. */
const AROUND = [
  [1, 1],
  [1, 0],
  [1, -1],
  [-1, -1],
  [-1, 0],
  [-1, 1],
] as const
