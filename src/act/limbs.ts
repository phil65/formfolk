import { about, add, between, cross, dot, length, scaled, sub, times, turned, unit } from '../figure/math.js'
import type { Quat, Vec3 } from '../figure/types.js'
import { clamp, forward, lerp, mix, near as nearest, pitch, slerp, yaw } from './math.js'
import type { Arm, Body, Frame, Leg } from './rig.js'
import type { FootNow } from './steps.js'

/** The way at right angles to `way` that points most to where `pole` does. */
export function across(way: Vec3, pole: Vec3): Vec3 {
  const n = unit(way)
  const side = sub(pole, scaled(n, dot(pole, n)))
  return unit(length(side) < 1e-5 ? cross(n, Math.abs(n[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0]) : side)
}

/** Where the middle joint of two bones is that reach from `from` to `to`, bent towards `pole`. */
export function middle(from: Vec3, to: Vec3, first: number, second: number, pole: Vec3): { middle: Vec3; end: Vec3 } {
  const way = sub(to, from)
  const far = clamp(length(way), Math.abs(first - second) + 1e-4, (first + second) * 0.9995)
  const n = unit(way)
  const side = across(way, pole)
  const cos = clamp((first * first + far * far - second * second) / (2 * first * far), -1, 1)
  const sin = Math.sqrt(1 - cos * cos)
  return {
    middle: add(from, scaled(add(scaled(n, cos), scaled(side, sin)), first)),
    end: add(from, scaled(n, far)),
  }
}

/** Where a knee points: between where the hips face and where the toes point. */
export const kneeYaw = (heading: number, foot: FootNow): number => lerp(heading, nearest(heading, foot.yaw), 0.5)

/** A leg from the hip to where the foot is: knee forward, the foot as it stands or swings. */
export function setLeg(frame: Frame, leg: Leg, foot: FootNow, heading: number): void {
  const hip = frame.place(leg.hip)
  const facing = kneeYaw(heading, foot)
  const { middle: knee, end } = middle(hip, foot.ankle, leg.thigh, leg.shin, forward(facing))
  const base = yaw(facing)
  const thigh = times(between(turned(base, leg.thighRest), sub(knee, hip)), base)
  frame.stand(leg.hip, thigh)
  frame.stand(leg.knee, times(between(turned(thigh, leg.shinRest), sub(end, knee)), thigh))
  frame.stand(leg.foot, times(foot.on, pitch(foot.pitch)))
  frame.stand(leg.toe, times(foot.on, pitch(foot.toes)))
}

/** How upper arm and forearm stand in the world. */
interface Stands {
  upper: Quat
  fore: Quat
}

/** As often at most: a few times are enough but for an arm that is almost straight or folded. */
const ROUNDS = 24
/** From this round on it goes half of the way: else a place close to the shoulder would throw it to and fro. */
const HALVED = 3

/**
 * An arm worked out from where it starts, `solve`. A shoulder goes along with its arm and moves that place, a few
 * centimetres at most: so it is worked out again until the place stays.
 */
function settled(frame: Body, arm: Arm, solve: (start: Vec3) => Stands): Stands {
  let start = frame.place(arm.arm)
  let goal = solve(start)
  for (let round = 0; round < ROUNDS; round++) {
    const now = frame.startOf(arm, turned(goal.upper, arm.upperRest))
    const moved = length(sub(now, start))
    start = round < HALVED ? now : mix(start, now, 0.5)
    if (moved < 1e-5) break
    goal = solve(start)
  }
  return goal
}
/**
 * How upper arm and forearm stand in the world when the wrist is at `to`, a place or one that goes with the start of the
 * arm; the elbow towards `pole`, and from there `lift` degrees out and up about the line from shoulder to wrist.
 */
export function armTo(frame: Body, arm: Arm, to: Vec3 | ((start: Vec3) => Vec3), pole: Vec3, lift = 0): Stands {
  const base = frame.world(arm.arm)
  const whole = arm.upper + arm.fore
  const soft = 0.04 * whole
  const goalOf = (start: Vec3) => (typeof to === 'function' ? to(start) : to)
  // The elbow keeps its side while the start of the arm moves: near the pole a little of that would throw it about. So
  // it is taken from where an arm starts as it was grown, whatever this one did before.
  const first = frame.startOf(arm, turned(frame.world(frame.parentOf(arm.shoulder)), arm.upperRest))
  const line = sub(goalOf(first), first)
  const low = across(line, pole)
  const side = lift === 0 ? low : turned(about(unit(line), arm.side === 'left' ? lift : -lift), low)
  return settled(frame, arm, (start) => {
    const goal = goalOf(start)
    // The last bit of its length an arm stretches more and more slowly: else the elbow would snap when it gets straight.
    const way = sub(goal, start)
    const far = length(way)
    const over = far - (whole - soft)
    const near = over > 0 ? add(start, scaled(way, (whole - soft * Math.exp(-over / soft)) / far)) : goal
    const { middle: elbow, end } = middle(start, near, arm.upper, arm.fore, side)
    const upper = times(between(turned(base, arm.upperRest), sub(elbow, start)), base)
    return { upper, fore: times(between(turned(upper, arm.foreRest), sub(end, elbow)), upper) }
  })
}

/** How a straight arm stands in the world that points at `to`. */
export function armAt(frame: Body, arm: Arm, to: Vec3): Stands {
  const base = frame.world(arm.arm)
  return settled(frame, arm, (start) => {
    const way = sub(to, start)
    const upper = times(between(turned(base, arm.upperRest), way), base)
    return { upper, fore: times(between(turned(upper, arm.foreRest), way), upper) }
  })
}

/** Moves an arm towards how it should stand, by `weight`. */
export function blendArm(frame: Frame, arm: Arm, goal: { upper: Quat; fore: Quat }, weight: number): void {
  const under = frame.world(frame.parentOf(arm.arm))
  frame.set(arm.arm, slerp(frame.get(arm.arm), times(inverseOf(under), goal.upper), weight))
  frame.set(arm.elbow, slerp(frame.get(arm.elbow), times(inverseOf(goal.upper), goal.fore), weight))
}

const inverseOf = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]]
