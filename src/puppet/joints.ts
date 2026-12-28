/** The joints of a puppet, all 64 by their names: an actor turns fingers too, though a mitten has none. */
import { add, scaled, sub, unit } from '../figure/math.js'
import type { DrapeLine, JointName, Skeleton, SkinJoint, Vec3 } from '../figure/types.js'
import { JOINTS } from '../model/names.js'
import { type Hang, lerp, smooth } from './mesh.js'
import type { Sizes } from './sizes.js'

/** What each joint hangs on, without its side. */
const HANGS_ON: Record<string, string> = {
  ...{ spine_1: 'hips', spine_2: 'spine_1', spine_3: 'spine_2', neck: 'spine_3', head: 'neck', eye: 'head' },
  ...{ shoulder: 'spine_3', arm: 'shoulder', elbow: 'arm', hand: 'elbow' },
  ...{ leg: 'hips', knee: 'leg', foot: 'knee', toe_base: 'foot' },
}
const SIDE = /^(left|right)_/

function parentOf(name: JointName): number {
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

/** Where each joint of the left side and the middle is, barefoot. The right side mirrors it. */
function placesOf(s: Sizes, eye: Vec3): Map<string, Vec3> {
  const trunk = s.shoulder - s.hip
  const arm: Vec3 = [s.wide.shoulder + 0.35 * s.arm.thick, s.shoulder - 0.04 * s.height, 0]
  const hand = add(arm, scaled(DOWN, s.arm.long))
  const places = new Map<string, Vec3>([
    ['hips', [0, s.hip + 0.015 * s.height, 0]],
    ['spine_1', [0, s.hip + 0.2 * trunk, 0]],
    ['spine_2', [0, s.hip + 0.42 * trunk, 0]],
    ['spine_3', [0, s.hip + 0.66 * trunk, 0]],
    ['neck', [0, s.shoulder - 0.01 * s.height, 0]],
    // The head nods about a place inside it: about its chin it would dive into the trunk.
    ['head', [0, s.head.y - 0.72 * s.head.tall, -0.1 * s.head.deep]],
    ['eye', eye],
    ['shoulder', [0.3 * arm[0], arm[1], 0]],
    ['arm', arm],
    ['elbow', add(arm, scaled(DOWN, 0.5 * s.arm.long))],
    ['hand', hand],
    ['leg', [s.legAt, s.hip, 0]],
    ['knee', [s.legAt, (s.hip + s.ankle) / 2, 0]],
    ['foot', [s.legAt, s.ankle, 0]],
    ['toe_base', [s.legAt, 0.35 * s.ankle, s.foot]],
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

/** The joints and, as the shapes ask for them, those that move vertices. */
export class Bones {
  readonly skeleton: Skeleton
  readonly #bones = new Map<string, number>()
  readonly #places: Map<string, Vec3>

  constructor(
    readonly sizes: Sizes,
    eye: Vec3,
  ) {
    this.#places = placesOf(sizes, eye)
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
    const names = ['hips', 'spine_1', 'spine_2', 'spine_3'] as const
    const above = names.findIndex((name) => this.at(name)[1] > y)
    if (above === 0) return [[this.bone('hips'), 1]]
    if (above < 0) return [[this.bone('spine_3'), 1]]
    const [low, high] = [names[above - 1]!, names[above]!]
    const share = smooth(y, this.at(low)[1], this.at(high)[1])
    return [
      [this.bone(low), 1 - share],
      [this.bone(high), share],
    ]
  }

  /** Free cloth on one side of the legs, above the knees or below them: it lies over the leg furthest out there. */
  #drape(k: number, shin: boolean): number {
    const key = `drape ${k} ${shin}`
    const known = this.#bones.get(key)
    if (known !== undefined) return known
    const on = shin ? this.#drape(k, false) : -1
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
    const drape = { rest: [x * ax, ay, az] as Vec3, toward: [x / far, 0, z / far] as Vec3, lines, on }
    return this.#add(key, { follows: j('hips'), driver: -1, fraction: 0, drape })
  }

  /** What cloth around the legs follows at a place: the trunk above them, free cloth below. */
  cloth([x, y, z]: Vec3): Hang {
    const free = smooth(this.sizes.hip + 0.02 * this.sizes.height - y, 0, 0.05 * this.sizes.height)
    const held = this.trunk(y)
    if (free === 0) return held
    const { legAt } = this.sizes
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
              [this.#drape(k, false), free * share * (1 - shin)] as const,
              ...(shin > 0 ? [[this.#drape(k, true), free * share * shin] as const] : []),
            ],
      ),
    ]
  }

  /** What a place on a limb follows, by how far along it is: 0 its root, 0.5 elbow or knee, 1 wrist or ankle. */
  limb(root: JointName, middle: JointName, along: number): Hang {
    const share = smooth(along, 0.4, 0.6)
    return [
      [this.bone(root), 1 - share],
      [this.bone(middle), share],
    ]
  }

  /** Between a joint and the next of its limb. */
  between(from: JointName, to: JointName, t: number): Vec3 {
    const [a, b] = [this.at(from), this.at(to)]
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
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
