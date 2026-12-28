import { add, between, cross, dot, length, scaled, sub, times, turned, unit } from '../figure/math.js'
import type { Quat, Vec3 } from '../figure/types.js'
import { clamp, forward, lerp, near as nearest, pitch, slerp, yaw } from './math.js'
import type { Arm, Frame, Leg } from './rig.js'
import type { FootNow } from './steps.js'

/** Where the middle joint of two bones is that reach from `from` to `to`, bent towards `pole`. */
function middle(from: Vec3, to: Vec3, first: number, second: number, pole: Vec3): { middle: Vec3; end: Vec3 } {
  const way = sub(to, from)
  const far = clamp(length(way), Math.abs(first - second) + 1e-4, (first + second) * 0.9995)
  const n = unit(way)
  let side = sub(pole, scaled(n, dot(pole, n)))
  if (length(side) < 1e-5) side = cross(n, [1, 0, 0])
  side = unit(side)
  const cos = clamp((first * first + far * far - second * second) / (2 * first * far), -1, 1)
  const sin = Math.sqrt(1 - cos * cos)
  return {
    middle: add(from, scaled(add(scaled(n, cos), scaled(side, sin)), first)),
    end: add(from, scaled(n, far)),
  }
}

/** A leg from the hip to where the foot is: knee forward, the foot as it stands or swings. */
export function setLeg(frame: Frame, leg: Leg, foot: FootNow, heading: number): void {
  const hip = frame.place(leg.hip)
  // The knee points between where the hips face and where the toes point.
  const facing = lerp(heading, nearest(heading, foot.yaw), 0.5)
  const { middle: knee, end } = middle(hip, foot.ankle, leg.thigh, leg.shin, forward(facing))
  const base = yaw(facing)
  const thigh = times(between(turned(base, leg.thighRest), sub(knee, hip)), base)
  frame.stand(leg.hip, thigh)
  frame.stand(leg.knee, times(between(turned(thigh, leg.shinRest), sub(end, knee)), thigh))
  frame.stand(leg.foot, times(yaw(foot.yaw), pitch(foot.pitch)))
  // On the floor the toes stay flat while the heel comes up; in the air they go with the foot.
  frame.stand(leg.toe, times(yaw(foot.yaw), pitch(foot.pitch > 0 ? foot.pitch * foot.air : foot.pitch)))
}

/** How upper arm and forearm stand in the world when the wrist is at `to`, the elbow towards `pole`. */
export function armTo(frame: Frame, arm: Arm, to: Vec3, pole: Vec3): { upper: Quat; fore: Quat } {
  const shoulder = frame.place(arm.arm)
  // The last bit of its length an arm stretches more and more slowly: else the elbow would snap when it gets straight.
  const way = sub(to, shoulder)
  const far = length(way)
  const whole = arm.upper + arm.fore
  const soft = 0.04 * whole
  const over = far - (whole - soft)
  const near = over > 0 ? add(shoulder, scaled(way, (whole - soft * Math.exp(-over / soft)) / far)) : to
  const { middle: elbow, end } = middle(shoulder, near, arm.upper, arm.fore, pole)
  const base = frame.world(arm.arm)
  const upper = times(between(turned(base, arm.upperRest), sub(elbow, shoulder)), base)
  return { upper, fore: times(between(turned(upper, arm.foreRest), sub(end, elbow)), upper) }
}

/** How a straight arm stands in the world that points at `to`. */
export function armAt(frame: Frame, arm: Arm, to: Vec3): { upper: Quat; fore: Quat } {
  const shoulder = frame.place(arm.arm)
  const base = frame.world(arm.arm)
  const way = sub(to, shoulder)
  const upper = times(between(turned(base, arm.upperRest), way), base)
  return { upper, fore: times(between(turned(upper, arm.foreRest), way), upper) }
}

/** Moves an arm towards how it should stand, by `weight`. */
export function blendArm(frame: Frame, arm: Arm, goal: { upper: Quat; fore: Quat }, weight: number): void {
  const under = frame.world(frame.parentOf(arm.arm))
  frame.set(arm.arm, slerp(frame.get(arm.arm), times(inverseOf(under), goal.upper), weight))
  frame.set(arm.elbow, slerp(frame.get(arm.elbow), times(inverseOf(goal.upper), goal.fore), weight))
}

const inverseOf = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]]
