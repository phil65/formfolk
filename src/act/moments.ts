import { add, length, sub, turned } from '../figure/math.js'
import type { Pose, Quat, Vec3 } from '../figure/types.js'
import type { Actor } from './actor.js'
import { Frame, type Rig, type Side } from './rig.js'
import type { Ground } from './steps.js'
import type { Heard } from './told.js'

export type MotionPart = `${Side} ${'foot' | 'hand'}` | 'head' | 'hips'

// Metres from which on something counts. What formfolk's own motion comes to: test/check-motion.test.ts.
/** The sole is on the ground up to so far over it. */
const TOUCHING = 0.003
const SUNK = 0.01
/** In a thirtieth of a second: so far and so many times farther than right before and after, or so far whatever is around. */
const JUMPING = { seconds: 1 / 30, far: 0.08, times: 4, always: 0.5 }

/** Heel, ball and tip of a sole: where they are, and how far over the ground. */
type Sole = { at: Vec3; over: number }[]

/** What the check needs of a body at one second. */
export interface Moment {
  root: Vec3
  soles: Record<Side, Sole>
  /** Whether a foot swings as the steps have it: then it may graze the ground, and cut the edge of a stair. */
  swings: Record<Side, boolean>
  /** Against the hips, so that the way all of them go does not count. */
  parts: Record<Exclude<MotionPart, 'hips'>, Vec3>
}

/** A pose worked out, joint by joint: what the check asks of a `Frame`. */
export interface Stance {
  readonly root: Vec3
  place(joint: number): Vec3
  world(joint: number): Quat
}

/** A pose, to be asked where its joints are. */
export function stanceIn(rig: Rig, { root, turns }: Pose): Stance {
  const frame = new Frame(rig)
  frame.turns.set(turns)
  frame.move(root)
  return frame
}

/** Somebody at a second. */
export const stanceAt = (actor: Actor, rig: Rig, t: number): Stance => stanceIn(rig, actor.poseAt(t))

function soleOf({ legs, rest }: Rig, frame: Stance, side: Side, ground: Ground): Sole {
  const { foot, toe, heelFrom, toeFrom } = legs[side]
  const thick = rest[toe]![1]
  const points: [number, Vec3][] = [
    [foot, heelFrom],
    [toe, [0, -thick, 0]],
    [toe, [0, -thick, 0.45 * Math.hypot(toeFrom[0], toeFrom[2])]],
  ]
  return points.map(([joint, from]) => {
    const at = add(frame.place(joint), turned(frame.world(joint), from))
    return { at, over: at[1] - ground(at[0], at[2]) }
  })
}

export function momentOf({ rig, legs }: Heard, frame: Stance, t: number): Moment {
  const off = (joint: number) => sub(frame.place(joint), frame.root)
  const sole = (side: Side) => soleOf(rig, frame, side, legs.ground)
  const swings = (side: Side) => {
    const planned = legs.foot(side, t)
    return planned.air > 0 && length(sub(planned.ankle, frame.place(rig.legs[side].foot))) < 0.05
  }
  return {
    root: frame.root,
    soles: { left: sole('left'), right: sole('right') },
    swings: { left: swings('left'), right: swings('right') },
    parts: {
      head: off(rig.joint.head),
      'left hand': off(rig.arms.left.hand),
      'right hand': off(rig.arms.right.hand),
      'left foot': off(rig.legs.left.foot),
      'right foot': off(rig.legs.right.foot),
    },
  }
}

/** Metres a foot that is down moved since the moment before: by the point of its sole that moved least, so it may roll and pivot. */
export function slid(before: Moment, now: Moment, side: Side): number {
  if (before.swings[side] || now.swings[side]) return 0
  const moved = now.soles[side].flatMap(({ at, over }, k) => {
    const last = before.soles[side][k]!
    return Math.max(over, last.over) < TOUCHING ? [Math.hypot(at[0] - last.at[0], at[2] - last.at[2])] : []
  })
  return moved.length ? Math.min(...moved) : 0
}

/** Metres a foot is under the ground. Across the edge of a stair the lower ground counts: steps know nothing of edges. */
export function sunk({ soles, swings }: Moment, side: Side, ground: Ground): number {
  if (swings[side]) return 0
  const deepest = Math.max(...soles[side].map(({ over }) => -over))
  if (deepest <= SUNK) return 0
  const [heel, , tip] = soles[side].map(({ at }) => at) as [Vec3, Vec3, Vec3]
  const [dx, dz] = [tip[0] - heel[0], tip[2] - heel[2]]
  const heights = [0, 0.2, 0.4, 0.6, 0.8, 1].map((share) => ground(heel[0] + dx * share, heel[2] + dz * share))
  const edge = heights.some((height, i) => i > 0 && Math.abs(height - heights[i - 1]!) > 0.4 * Math.hypot(dx, dz))
  const deep = edge ? Math.min(...heights) - Math.min(...soles[side].map(({ at }) => at[1])) : deepest
  return deep > SUNK ? deep : 0
}

/** Metres a part jumps at each moment; 0 where it moves about as fast as right before and after. */
export function jumps(at: readonly Vec3[], step: number): number[] {
  const wide = Math.max(1, Math.round(JUMPING.seconds / step))
  const far = at.map((now, i) => (i < wide ? 0 : length(sub(now, at[i - wide]!))))
  return far.map((now, i) => {
    if (now > JUMPING.always) return now
    const around = Math.max(far[i - wide] ?? 0, far[i + wide] ?? 0)
    return now > JUMPING.far && now > JUMPING.times * around ? now : 0
  })
}
