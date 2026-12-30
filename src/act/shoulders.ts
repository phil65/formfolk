import { times } from '../figure/math.js'
import type { Quat, Vec3 } from '../figure/types.js'
import { clamp, lerp, RAD, roll, smooth, yaw } from './math.js'
import type { Arm } from './rig.js'

/**
 * How collar bone and shoulder blade stand while an arm goes up, in degrees at every `STEP` of the upper arm from
 * hanging: Ludewig et al. 2009 (J Bone Joint Surg Am 91:378), pins in the bones of 12 people. The first of each is
 * their table of the hanging arm, the others are read off their figures 5-A and 5-C (docs/internals.md, "Acting").
 */
const STEP = 20
const COLLAR = {
  /** The collar bone up and back, for an arm that is raised forward. */
  ahead: { up: [5.9, 9.8, 10.5, 11.9, 12.9, 13.9, 14.4], back: [19.2, 19.8, 21.3, 22.7, 24, 25.8, 31.7] },
  /** The same for an arm that is raised to the side. */
  aside: { up: [5.9, 13, 15.1, 16.7, 17.6, 19, 19.4], back: [19.2, 28.7, 33.3, 37.1, 39.5, 41.8, 43.9] },
}
/** The blade turned up, on the average of both ways, and how far it stands forward of straight aside. */
const BLADE = { up: [5.4, 12, 18.6, 25.5, 31.7, 38, 45], forward: 38 }
/** Usual lengths in metres: the collar bone, and the joint of the arm from its outer end, on the blade. */
const BONES = { collar: 0.15, out: 0.005, below: 0.037 }

/** A curve through values at every `STEP`, level at both ends: from the last one on it stays there. */
function along(values: readonly number[], degrees: number): number {
  const last = values.length - 1
  const x = clamp(degrees / STEP, 0, last)
  const i = Math.min(Math.floor(x), last - 1)
  const t = x - i
  const slope = (k: number) => (k === 0 || k === last ? 0 : (values[k + 1]! - values[k - 1]!) / 2)
  const [from, to] = [values[i]!, values[i + 1]!]
  return lerp(from, to, t * t * (3 - 2 * t)) + t * (1 - t) * ((1 - t) * slope(i) - t * slope(i + 1))
}

/**
 * How far to the side of straight ahead an upper arm is, 0 to 1: 1 also behind the back, 0 also across the chest. Where
 * it hangs or stands straight up there is no such way; the curves of both meet there. The cube of the sine puts an arm
 * 50° from straight ahead where the study has it, at 0.45.
 */
function asideness(out: number, ahead: number): number {
  const flat = Math.hypot(out, ahead)
  if (flat < 1e-6) return 0.5
  if (ahead > 0) return out > 0 ? (out / flat) ** 3 : 0
  return out > 0 ? 1 : (-ahead / flat) ** 3
}

/** Where the joint of an arm is from the inner end of the collar bone, in degrees. */
export interface Shoulder {
  up: number
  back: number
}

/**
 * Where the joint of an arm is from the inner end of the collar bone, in degrees up and back, for an upper arm that
 * points so far out, up and ahead. Our one joint stands for collar bone and blade, and a good part of the way of the
 * arm's joint comes from the blade that turns under the end of the collar bone.
 */
export function shoulderBy([out, up, ahead]: Vec3): Shoulder {
  const raised = Math.atan2(Math.hypot(out, ahead), -up) / RAD
  // Beyond the last value the difference between forward and aside goes, as straight up is neither.
  const side = lerp(asideness(out, ahead), 0.5, smooth((raised - 120) / 60))
  const collar = (way: 'up' | 'back') =>
    lerp(along(COLLAR.ahead[way], raised), along(COLLAR.aside[way], raised), side) * RAD
  const [lifted, back, blade] = [collar('up'), collar('back'), along(BLADE.up, raised) * RAD]
  const outward = BONES.out * Math.cos(blade) + BONES.below * Math.sin(blade)
  const long = BONES.collar * Math.cos(lifted)
  const x = long * Math.cos(back) + outward * Math.cos(BLADE.forward * RAD)
  const y = BONES.collar * Math.sin(lifted) + BONES.out * Math.sin(blade) - BONES.below * Math.cos(blade)
  const z = outward * Math.sin(BLADE.forward * RAD) - long * Math.sin(back)
  return { up: Math.atan2(y, Math.hypot(x, z)) / RAD, back: Math.atan2(-z, x) / RAD }
}

/** The turn that an arm gives its shoulder, in the axes of the chest: none for one that points as it was grown. */
export function followed({ side, grown }: Arm, points: Vec3): Quat {
  const out = side === 'left' ? 1 : -1
  const now = shoulderBy([out * points[0], points[1], points[2]])
  return times(yaw(out * (now.back - grown.back)), roll(out * (now.up - grown.up)))
}
