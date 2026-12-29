import { SHAPES } from '../model/names.js'
import {
  about,
  add,
  between,
  cross,
  dot,
  IDENTITY,
  inverse,
  length,
  matrixOf,
  multiply,
  scaled,
  sub,
  times,
  turned,
  unit,
} from './math.js'
import type { Drape, Figure, JointName, Part, Pose, Quat, Skeleton, Vec3 } from './types.js'

/** The A-pose the figure was grown in: nothing is turned, the face is at rest. */
export function restPose(figure: Figure): Pose {
  const turns = new Float32Array(figure.skeleton.joints.length * 4)
  for (let j = 0; j < figure.skeleton.joints.length; j++) turns[j * 4 + 3] = 1
  return { root: figure.skeleton.joints[0]!.rest, turns, shapes: new Float32Array(SHAPES.length) }
}

const jointIndex = (skeleton: Skeleton, name: JointName): number => {
  const at = skeleton.joints.findIndex((joint) => joint.name === name)
  if (at < 0) throw new Error(`The figure has no joint "${name}".`)
  return at
}

/** How one joint is turned in a pose. */
export function turnOf(pose: Pose, joint: number): Quat {
  return [pose.turns[joint * 4]!, pose.turns[joint * 4 + 1]!, pose.turns[joint * 4 + 2]!, pose.turns[joint * 4 + 3]!]
}

/** Turns one joint, in model axes under its parent: after what it was turned by before. */
export function turn(figure: Figure, pose: Pose, name: JointName, by: Quat): void {
  const joint = jointIndex(figure.skeleton, name)
  pose.turns.set(times(by, turnOf(pose, joint)), joint * 4)
}

/** Where each joint is and how it is turned in the world: nine numbers a joint, row by row. */
export interface Placed {
  /** x, y, z of the 64 joints. */
  places: Float32Array
  /** How each of the 64 joints is turned (W in design §4). */
  turns: Float32Array
  /** How each of the skinning joints is turned (D in design §4). */
  skin: Float32Array
  /** x, y, z of the place each skinning joint turns about: its joint's, or a joint of free cloth's own. */
  spots: Float32Array
}

/** Where a skinning joint turns in the A-pose. */
export function pivotOf(skeleton: Skeleton, d: number): Vec3 {
  const { follows, drape } = skeleton.skinning[d]!
  return drape ? drape.rest : skeleton.joints[follows]!.rest
}

/** Lines within about this many metres of the furthest one share a joint of free cloth. */
const SHARED = 0.04
/** Cloth begins to lie down when its line has swung this far forward, in radians, and lies when it has swung so far. */
const LYING = [0.6, 1.3] as const

/**
 * How a joint of free cloth is turned under the joint it follows, as nine numbers: as the line that is furthest out
 * in the joint's direction is swung from its rest direction, and as much shorter along it as that line now is (a
 * bent leg from hip to ankle), so a hem stays where the line ends. Swings are an axis times its angle, so lines can
 * share. `lift`: how far the joint itself moves from its place then, when the cloth lies.
 */
function drapeTurn(
  skeleton: Skeleton,
  drape: Drape,
  places: Float32Array,
  turns: Float32Array,
  follows: number,
  out: Float32Array,
  lift: [number, number, number],
): void {
  lift.fill(0)
  const w = follows * 9
  /** A way in the world, in the axes of the joint it follows: by the transpose of how that is turned. */
  const within = (a: number, b: number): Vec3 => {
    const d = [0, 1, 2].map((axis) => places[b * 3 + axis]! - places[a * 3 + axis]!)
    return [
      turns[w]! * d[0]! + turns[w + 3]! * d[1]! + turns[w + 6]! * d[2]!,
      turns[w + 1]! * d[0]! + turns[w + 4]! * d[1]! + turns[w + 7]! * d[2]!,
      turns[w + 2]! * d[0]! + turns[w + 5]! * d[1]! + turns[w + 8]! * d[2]!,
    ]
  }
  // How far out a joint is counts along the floor: cloth hangs down, however the hips are tilted. For hips that lie
  // flat there is no such direction, and their own counts.
  const [tx, ty, tz] = drape.toward
  const level: Vec3 = [
    turns[w]! * tx + turns[w + 1]! * ty + turns[w + 2]! * tz,
    0,
    turns[w + 6]! * tx + turns[w + 7]! * ty + turns[w + 8]! * tz,
  ]
  const flat = length(level)
  const outOf = (joint: number): number => {
    if (flat < 0.3) return dot(within(follows, joint), drape.toward)
    const d = [0, 2].map((axis) => places[joint * 3 + axis]! - places[follows * 3 + axis]!)
    return (d[0]! * level[0] + d[1]! * level[2]) / flat
  }
  const lines = drape.lines.map(({ from, to, by, less }) => {
    const before = sub(skeleton.joints[to]!.rest, skeleton.joints[from]!.rest)
    const after = within(from, to)
    const rest = unit(before)
    const now = unit(after)
    const across = cross(rest, now)
    const sine = length(across)
    return {
      rest,
      swing: sine < 1e-9 ? ([0, 0, 0] as Vec3) : scaled(across, Math.atan2(sine, dot(rest, now)) / sine),
      long: length(after) / length(before),
      reach: outOf(by) - less,
    }
  })
  const furthest = Math.max(...lines.map(({ reach }) => reach))
  let sum = 0
  let swing: Vec3 = [0, 0, 0]
  let along: Vec3 = [0, 0, 0]
  let long = 0
  for (const line of lines) {
    const share = Math.exp((line.reach - furthest) / SHARED)
    sum += share
    swing = add(swing, scaled(line.swing, share))
    along = add(along, scaled(line.rest, share))
    long += share * line.long
  }
  swing = scaled(swing, 1 / sum)
  long /= sum
  along = unit(along)
  if (drape.never) {
    // Leaning towards +z is a turn about -x: the axis of leaning towards a level direction t is t × up.
    const axis: Vec3 = [-drape.never[2], 0, drape.never[0]]
    const lean = dot(swing, axis)
    if (lean > 0) swing = sub(swing, scaled(axis, lean))
  }
  const angle = length(swing)
  matrixOf(angle < 1e-9 ? IDENTITY : about(swing, (angle * 180) / Math.PI), 0, out, 0)
  if (drape.lies) {
    const t = Math.min(1, Math.max(0, (-swing[0] - LYING[0]) / (LYING[1] - LYING[0])))
    const level = t * t * (3 - 2 * t)
    // Nearer to the joint in the axes of the A-pose, and as long as before.
    const [across, near] = drape.lies.map((share) => 1 + (share - 1) * level) as [number, number, number]
    const up = drape.lies[2] * level
    for (let r = 0; r < 9; r += 3) {
      lift[r / 3] = up * out[r + 2]!
      out[r]! *= across
      out[r + 2]! *= near
    }
  }
  if (Math.abs(long - 1) < 1e-6) return
  // Shorter along the line, as wide as before: (turn) · (1 + (long - 1) · along alongᵀ).
  for (let r = 0; r < 3; r++) {
    const turnedAlong = out[r * 3]! * along[0] + out[r * 3 + 1]! * along[1] + out[r * 3 + 2]! * along[2]
    for (let c = 0; c < 3; c++) out[r * 3 + c]! += (long - 1) * turnedAlong * along[c]!
  }
}

/** A pose worked out: design §4, checked against GNM's own code. */
export function placed(skeleton: Skeleton, pose: Pose): Placed {
  const { joints, skinning } = skeleton
  const places = new Float32Array(joints.length * 3)
  const turns = new Float32Array(joints.length * 9)
  const local = new Float32Array(9)
  joints.forEach(({ parent, rest }, j) => {
    matrixOf(pose.turns, j * 4, local, 0)
    if (parent < 0) {
      turns.set(local, 0)
      places.set(pose.root, 0)
      return
    }
    multiply(turns, parent * 9, local, 0, turns, j * 9)
    const from = joints[parent]!.rest
    const d = sub(rest, from)
    for (let r = 0; r < 3; r++) {
      const w = parent * 9 + r * 3
      places[j * 3 + r] = places[parent * 3 + r]! + turns[w]! * d[0] + turns[w + 1]! * d[1] + turns[w + 2]! * d[2]
    }
  })
  const skin = new Float32Array(skinning.length * 9)
  const spots = new Float32Array(skinning.length * 3)
  const twist = new Float32Array(9)
  const lift: [number, number, number] = [0, 0, 0]
  skinning.forEach(({ follows, driver, fraction, drape }, d) => {
    if (drape) {
      drapeTurn(skeleton, drape, places, turns, follows, twist, lift)
      multiply(turns, follows * 9, twist, 0, skin, d * 9)
      // Carried by what it hangs on: that one's place, and its turn of the way from there to here.
      const on = drape.on
      const from = on < 0 ? joints[follows]!.rest : pivotOf(skeleton, on)
      const carried = on < 0 ? turns.subarray(follows * 9, follows * 9 + 9) : skin.subarray(on * 9, on * 9 + 9)
      const place = on < 0 ? places.subarray(follows * 3, follows * 3 + 3) : spots.subarray(on * 3, on * 3 + 3)
      const way = sub(drape.rest, from)
      for (let r = 0; r < 3; r++) {
        const w = follows * 9 + r * 3
        spots[d * 3 + r] =
          place[r]! + carried[r * 3]! * way[0] + carried[r * 3 + 1]! * way[1] + carried[r * 3 + 2]! * way[2]
        if (drape.lies) spots[d * 3 + r]! += turns[w]! * lift[0] + turns[w + 1]! * lift[1] + turns[w + 2]! * lift[2]
      }
      return
    }
    spots.set(places.subarray(follows * 3, follows * 3 + 3), d * 3)
    if (driver < 0) {
      skin.set(turns.subarray(follows * 9, follows * 9 + 9), d * 9)
      return
    }
    const axis = joints[follows]!.axis
    let q = turnOf(pose, driver)
    if (q[3] < 0) q = [-q[0], -q[1], -q[2], -q[3]]
    const angle = 2 * Math.atan2(q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2], q[3])
    const share = driver === follows ? fraction - 1 : fraction
    matrixOf(about(axis, (share * angle * 180) / Math.PI), 0, twist, 0)
    multiply(turns, follows * 9, twist, 0, skin, d * 9)
  })
  return { places, turns, skin, spots }
}

/** Places of the 64 joints in a pose, x, y, z each: for props and cameras. */
export function jointsOf(figure: Figure, pose: Pose): Float32Array {
  return placed(figure.skeleton, pose).places
}

/** A part's vertices at rest with the face shapes of a pose on them. */
export function shaped(part: Part, shapes: ArrayLike<number>): Float32Array {
  const out = Float32Array.from(part.positions)
  for (const { shape, vertices, deltas } of part.shapes) {
    const amount = shapes[shape] ?? 0
    if (amount === 0) continue
    for (let i = 0; i < vertices.length; i++) {
      const v = vertices[i]! * 3
      out[v]! += amount * deltas[i * 3]!
      out[v + 1]! += amount * deltas[i * 3 + 1]!
      out[v + 2]! += amount * deltas[i * 3 + 2]!
    }
  }
  return out
}

/** A part's vertices in a pose, worked out here instead of on the graphics card: for tests, pictures, exports. */
export function posed(figure: Figure, part: Part, pose: Pose): Float32Array {
  const { skinning } = figure.skeleton
  const { skin, spots } = placed(figure.skeleton, pose)
  const pivots = skinning.map((_, d) => pivotOf(figure.skeleton, d))
  const rest = shaped(part, pose.shapes)
  const out = new Float32Array(rest.length)
  for (let v = 0; v < rest.length / 3; v++) {
    let x = 0
    let y = 0
    let z = 0
    for (let k = 0; k < 4; k++) {
      const weight = part.weights[v * 4 + k]! / 255
      if (weight === 0) continue
      const d = part.joints[v * 4 + k]!
      const from = pivots[d]!
      const px = rest[v * 3]! - from[0]
      const py = rest[v * 3 + 1]! - from[1]
      const pz = rest[v * 3 + 2]! - from[2]
      const m = d * 9
      x += weight * (skin[m]! * px + skin[m + 1]! * py + skin[m + 2]! * pz + spots[d * 3]!)
      y += weight * (skin[m + 3]! * px + skin[m + 4]! * py + skin[m + 5]! * pz + spots[d * 3 + 1]!)
      z += weight * (skin[m + 6]! * px + skin[m + 7]! * py + skin[m + 8]! * pz + spots[d * 3 + 2]!)
    }
    out[v * 3] = x
    out[v * 3 + 1] = y
    out[v * 3 + 2] = z
  }
  return out
}

/** How a joint's parent is turned in the world, as a quaternion. */
function parentTurn(figure: Figure, pose: Pose, joint: number): Quat {
  let q: Quat = IDENTITY
  for (let j = figure.skeleton.joints[joint]!.parent; j >= 0; j = figure.skeleton.joints[j]!.parent) {
    q = times(turnOf(pose, j), q)
  }
  return q
}

/** Turns a joint so that the bone to `child` points along `toward`, a direction in the world. */
export function aim(figure: Figure, pose: Pose, name: JointName, child: JointName, toward: Vec3): void {
  const { joints } = figure.skeleton
  const joint = jointIndex(figure.skeleton, name)
  const bone = sub(joints[jointIndex(figure.skeleton, child)]!.rest, joints[joint]!.rest)
  const local = turned(inverse(parentTurn(figure, pose, joint)), toward)
  pose.turns.set(between(bone, local), joint * 4)
}

/** Bends a joint by `degrees` so that the bone to `child` swings towards `toward`, a direction at rest. */
export function bend(
  figure: Figure,
  pose: Pose,
  name: JointName,
  child: JointName,
  toward: Vec3,
  degrees: number,
): void {
  const { joints } = figure.skeleton
  const joint = jointIndex(figure.skeleton, name)
  const bone = unit(sub(joints[jointIndex(figure.skeleton, child)]!.rest, joints[joint]!.rest))
  turn(figure, pose, name, about(cross(bone, toward), degrees))
}

/** Moves the hips up or down until the lower foot stands where both stood at rest. */
export function grounded(figure: Figure, pose: Pose): Pose {
  const { joints } = figure.skeleton
  const feet = (['left_toe_base', 'right_toe_base', 'left_foot', 'right_foot'] as const).map((name) =>
    jointIndex(figure.skeleton, name),
  )
  const now = jointsOf(figure, pose)
  const lift = Math.max(...feet.map((j) => joints[j]!.rest[1] - now[j * 3 + 1]!))
  const lowest = Math.min(...feet.map((j) => now[j * 3 + 1]! - joints[j]!.rest[1]))
  return { ...pose, root: [pose.root[0], pose.root[1] + (lowest < 0 ? lift : -lowest), pose.root[2]] }
}

const SIDES = ['left', 'right'] as const

/** Standing at ease: the arms hang, a little away from the body, elbows and fingers not quite straight. */
export function standPose(figure: Figure): Pose {
  const pose = restPose(figure)
  for (const side of SIDES) {
    const out = side === 'left' ? 1 : -1
    aim(figure, pose, `${side}_arm`, `${side}_elbow`, [0.13 * out, -1, -0.05])
    aim(figure, pose, `${side}_elbow`, `${side}_hand`, [0.09 * out, -1, 0.16])
    for (const finger of ['index', 'middle', 'ring', 'pinky'] as const) {
      for (const n of [1, 2, 3] as const) {
        bend(
          figure,
          pose,
          `${side}_hand_${finger}_${n}`,
          `${side}_hand_${finger}_${(n + 1) as 2 | 3 | 4}`,
          [0, -1, 0.4],
          12,
        )
      }
    }
  }
  return pose
}

/** Poses to look at a figure in, and to try clothes on: the hard ones bend what clothes break at. */
export const POSES = {
  /** As it was grown: arms 45° down. */
  a: restPose,
  stand: standPose,
  /** Both arms up and out. */
  'arms-up'(figure: Figure): Pose {
    const pose = standPose(figure)
    for (const side of SIDES) {
      const out = side === 'left' ? 1 : -1
      pose.turns.set(IDENTITY, jointIndex(figure.skeleton, `${side}_arm`) * 4)
      aim(figure, pose, `${side}_arm`, `${side}_elbow`, [0.5 * out, 0.87, 0])
    }
    return pose
  },
  /** A deep knee bend, arms forward. */
  squat(figure: Figure): Pose {
    const pose = standPose(figure)
    turn(figure, pose, 'spine_1', about([1, 0, 0], 25))
    for (const side of SIDES) {
      const out = side === 'left' ? 1 : -1
      turn(figure, pose, `${side}_leg`, about([1, 0, 0], -100))
      turn(figure, pose, `${side}_knee`, about([1, 0, 0], 125))
      turn(figure, pose, `${side}_foot`, about([1, 0, 0], -25))
      pose.turns.set(IDENTITY, jointIndex(figure.skeleton, `${side}_arm`) * 4)
      aim(figure, pose, `${side}_arm`, `${side}_elbow`, [0.2 * out, -0.2, 1])
    }
    return grounded(figure, pose)
  },
  /** Sitting on a chair: hips and knees at 90°, hands on the thighs. */
  sit(figure: Figure): Pose {
    const pose = standPose(figure)
    for (const side of SIDES) {
      const out = side === 'left' ? 1 : -1
      turn(figure, pose, `${side}_leg`, about([1, 0, 0], -88))
      turn(figure, pose, `${side}_knee`, about([1, 0, 0], 88))
      pose.turns.set(IDENTITY, jointIndex(figure.skeleton, `${side}_arm`) * 4)
      aim(figure, pose, `${side}_arm`, `${side}_elbow`, [0.25 * out, -1, 0.35])
      pose.turns.set(IDENTITY, jointIndex(figure.skeleton, `${side}_elbow`) * 4)
      bend(figure, pose, `${side}_elbow`, `${side}_hand`, [-0.3 * out, 0, 1], 60)
    }
    return grounded(figure, pose)
  },
  /** A long stride: one leg far forward, the other back, arms swinging against them. */
  stride(figure: Figure): Pose {
    const pose = standPose(figure)
    turn(figure, pose, 'left_leg', about([1, 0, 0], -38))
    turn(figure, pose, 'left_knee', about([1, 0, 0], 8))
    turn(figure, pose, 'right_leg', about([1, 0, 0], 28))
    turn(figure, pose, 'right_knee', about([1, 0, 0], 30))
    turn(figure, pose, 'right_foot', about([1, 0, 0], 20))
    turn(figure, pose, 'left_arm', about([1, 0, 0], 30))
    turn(figure, pose, 'right_arm', about([1, 0, 0], -35))
    turn(figure, pose, 'spine_2', about([0, 1, 0], 12))
    return grounded(figure, pose)
  },
  /** Arms forward, the forearms twisted a quarter turn and the head turned: what twists has to stay round. */
  twist(figure: Figure): Pose {
    const pose = standPose(figure)
    turn(figure, pose, 'neck', about([0, 1, 0], 35))
    turn(figure, pose, 'head', about([0, 1, 0], 30))
    turn(figure, pose, 'spine_3', about([0, 1, 0], -25))
    for (const side of SIDES) {
      const out = side === 'left' ? 1 : -1
      pose.turns.set(IDENTITY, jointIndex(figure.skeleton, `${side}_arm`) * 4)
      aim(figure, pose, `${side}_arm`, `${side}_elbow`, [0.3 * out, -0.1, 1])
      pose.turns.set(IDENTITY, jointIndex(figure.skeleton, `${side}_elbow`) * 4)
      const { joints } = figure.skeleton
      const elbow = jointIndex(figure.skeleton, `${side}_elbow`)
      const hand = jointIndex(figure.skeleton, `${side}_hand`)
      turn(figure, pose, `${side}_hand`, about(sub(joints[hand]!.rest, joints[elbow]!.rest), 90 * out))
    }
    return pose
  },
} as const satisfies Record<string, (figure: Figure) => Pose>

export type PoseName = keyof typeof POSES
