import { add, sub, times, turned } from '../figure/math.js'
import type { Quat, Vec3 } from '../figure/types.js'
import { flies, type GaitShape, GAITS } from './gaits.js'
import type { PlaceNow, Sitting } from './legs.js'
import { kneeYaw } from './limbs.js'
import { clamp, forward, leftward, lerp, mix, pitch, RAD, roll, slerp, smooth, yaw } from './math.js'
import { drift, held } from './noise.js'
import { type Rig, type Side, SIDES } from './rig.js'
import { type FootNow, stepsAt } from './steps.js'
import type { Told } from './told.js'

/** Where the feet are at a second and how the hips hang between them; everything else of the body hangs on that. */
export interface Carried {
  at: PlaceNow
  gait: GaitShape
  /** How much of the gait's full speed they have, 0 to 1. */
  going: number
  sitting: { weight: number; bow: number; on?: Sitting }
  feet: Record<Side, FootNow>
  ahead: Vec3
  aside: Vec3
  /** How far the left foot is before the right one, in leg lengths. */
  spread: number
  /** Degrees: the hips turned with the leg in front, hanging to one side, the body leaning, and bowed to sit or rise. */
  pelvis: number
  list: number
  lean: number
  bow: number
  hips: Quat
  x: number
  z: number
  /** Where the hips would be if legs were endless, and how much too high that is for the legs there are. */
  free: number
  short: number
}

/** The lowest of some heights, without a kink where one takes over from another. */
function lowest(heights: number[]): number {
  const sharp = 220
  const least = Math.min(...heights)
  let sum = 0
  for (const height of heights) sum += Math.exp(-sharp * (height - least))
  return least - Math.log(sum) / sharp
}

/** Metres the hips go up and down with the steps. */
function bobOf({ at, gait, going }: Pick<Carried, 'at' | 'gait' | 'going'>, scale: number, legLength: number): number {
  if (at.move?.kind !== 'way') return 0
  const steps = stepsAt(at.move.marks, at.done)
  if (flies(gait)) {
    // A run is lowest in the middle of the stand, between the landing and where the toes leave (two steps after the
    // phase says): the leg gives under the weight, and pushes the body up into the flight.
    const over = (gait.phases[2] + 2 + gait.phases[1]) / 2
    return -going * scale * gait.bounce * Math.cos(2 * Math.PI * (steps - over))
  }
  // A walk is highest over the standing foot and lowest between two steps.
  const fall = (0.07 * at.move.step * at.move.step) / legLength
  return -going * fall * (1 - Math.cos(2 * Math.PI * (steps - 0.03))) * 0.5
}

/** A leg on a seat too high for it: where its ankle comes to, how much it hangs (0: the foot stays), and how far tipped. */
interface Hanging {
  ankle: Vec3
  share: number
  /** 0 to 1: how far the toes have room to go down. */
  tip: number
}

/** The way onto a seat and up from it at a second. */
interface Seating {
  /** Height of the hips when they sit, and how far they are back over the seat and up (or down) to it, 0 to 1. */
  seated: number
  back: number
  up: number
  /** How the legs hang when the feet do not reach the floor. */
  hanging?: Record<Side, Hanging>
}

/** Degrees that a hanging foot and its toes point down. */
const DROOP = { foot: 18, toes: 24 }

/** Where the hips of somebody who sits, sits down or gets up are between standing and the seat. */
export function seatingOf(told: Told, t: number, seat: Sitting, weight: number): Seating {
  const { rig, legs, manner } = told
  const at = legs.at(t)
  const [root, hipJoint] = [rig.rest[0]!, rig.rest[rig.legs.left.hip]!]
  const seated = seat.height + root[1] - hipJoint[1] + rig.seat
  const feet = { left: legs.foot('left', t), right: legs.foot('right', t) }
  const standing = (at.floor ?? legs.ground(at.x, at.z)) + root[1] - manner.sag * rig.scale
  const climbs = clamp((seated - standing) / (0.08 * rig.legLength))
  // As in `carriedAt`: on an askew seat too, body and knees go on facing as they stood.
  const facing = at.heading + pelvisOf(spreadOf(rig, at, feet))
  const hangs = (side: Side): Hanging => {
    const leg = rig.legs[side]
    const whole = leg.thigh + leg.shin
    const foot = feet[side]
    const hip = add([seat.x, seated, seat.z], turned(yaw(facing), sub(rig.rest[leg.hip]!, root)))
    const far = Math.hypot(foot.ankle[0] - hip[0], foot.ankle[2] - hip[2])
    const missing = hip[1] - foot.ankle[1] - reachUp(0.996 * whole, far)
    // A foot that nearly reaches is lifted a little: from a tenth of the leg on it hangs straight down from the knee.
    const much = clamp(missing / (0.1 * whole))
    if (much === 0) return { ankle: foot.ankle, share: 0, tip: 0 }
    const [dx, , dz] = forward(kneeYaw(facing, foot))
    const [x, z] = [hip[0] + dx * leg.thigh, hip[2] + dz * leg.thigh]
    // Where there is no room to hang, the foot stands on what is under it.
    const long = Math.hypot(leg.toeFrom[0], leg.toeFrom[2])
    const under = [-0.4, 0, 0.5, 1, 1.5].map((share) => legs.ground(x + share * long * dx, z + share * long * dz))
    const floor = Math.max(foot.ankle[1] - leg.ankle, ...under) + leg.ankle
    const free = hip[1] - leg.shin
    return {
      ankle: [x, Math.max(free, floor), z],
      share: Math.max(much * (2 - much), climbs),
      tip: clamp((free - floor) / (0.55 * long)),
    }
  }
  const hanging = { left: hangs('left'), right: hangs('right') }
  if (hanging.left.share === 0 && hanging.right.share === 0) return { seated, back: weight, up: weight }
  // On a seat higher than their hips are, they get up first and then back, else they would go through its edge.
  return {
    ...{ seated, hanging },
    back: lerp(weight, smooth((weight - 0.4) / 0.6), climbs),
    up: lerp(weight, smooth(weight / 0.55), climbs),
  }
}

/**
 * A foot on its way from the floor to where it hangs. It keeps to the hips: from as far under them as it stood to as far
 * as it hangs, so no leg gets longer than it is, however high the hips go.
 */
function lifted(
  foot: FootNow,
  { ankle, share, tip }: Hanging,
  weight: number,
  from: Vec3,
  now: Vec3,
  seat: Vec3,
): FootNow {
  if (share * weight === 0) return foot
  const under = mix(sub(foot.ankle, from), sub(ankle, seat), weight)
  const by = share * weight
  return {
    ...foot,
    ankle: mix(foot.ankle, add(now, under), share),
    on: slerp(foot.on, yaw(foot.yaw), by),
    pitch: lerp(foot.pitch, DROOP.foot * tip, by),
    toes: lerp(foot.toes, DROOP.toes * tip, by),
  }
}

/** How far the left foot is before the right one, in leg lengths, and degrees the hips turn with that. */
function spreadOf(rig: Rig, at: PlaceNow, feet: Record<Side, FootNow>): number {
  const [ax, , az] = forward(at.heading)
  const ahead = ({ ankle }: FootNow) => (ankle[0] - at.x) * ax + (ankle[2] - at.z) * az
  return clamp((ahead(feet.left) - ahead(feet.right)) / rig.legLength, -1.2, 1.2)
}
const pelvisOf = (spread: number): number => -7 * spread

/** How high a hip can be over the ankle of a leg that long, `far` beside it. */
const reachUp = (reach: number, far: number): number =>
  Math.sqrt(Math.max(reach * reach - far * far, (0.45 * reach) ** 2))

/** How far a runner's hips are inside of the way at most, about, as a share of the bend's radius. */
const INSIDE = 0.4

/** Degrees somebody leans into what makes them faster or slower, for a metre a second each second. */
const LEANING = 2.2

/**
 * Seconds around now at which a runner's heading counts for how they lean, and how much, least at the ends: they go into a
 * lean before the bend and come up after it, and a corner of the way does not throw them over.
 */
const BENDING = Array.from({ length: 13 }, (_, i) => {
  const far = (i - 6) / 7
  return { after: 0.55 * far, much: (1 - far * far) ** 2 }
})
const sumOf = (list: readonly number[]): number => list.reduce((sum, one) => sum + one, 0)
const [ALL, SPREAD] = [
  sumOf(BENDING.map(({ much }) => much)),
  sumOf(BENDING.map(({ after, much }) => much * after * after)),
]

/**
 * Degrees a runner leans into a bend, to the left when positive, as far as it takes not to fall out of it, and metres the
 * hips are `aside` with that, on their left as they head over the same seconds. The hips go round a smaller bend than the
 * feet, so they lean less where it is tight: else they would come out behind its middle and go backwards.
 */
function bankOf({ rig, legs }: Told, t: number, { speed }: PlaceNow): { bank: number; aside: Vec3 } {
  const headings = BENDING.map(({ after }) => legs.at(t + after).heading)
  // The slope of a line through them, and their mean.
  const turning = (sumOf(BENDING.map(({ after, much }, i) => much * after * headings[i]!)) / SPREAD) * RAD
  const facing = sumOf(BENDING.map(({ much }, i) => much * headings[i]!)) / ALL
  const high = rig.rest[0]![1]
  // Leaning all the way puts the hips the more inside the tighter the bend is: from `tight` on that is taken back.
  const tight = (turning * turning * high) / (9.81 * INSIDE)
  const most = Math.sin(28 * RAD)
  const sine = clamp(Math.sin(Math.atan((speed * turning) / 9.81)) / Math.hypot(1, tight), -most, most)
  const left = leftward(facing)
  return { bank: Math.asin(sine) / RAD, aside: [left[0] * sine * high, 0, left[2] * sine * high] }
}

const UPRIGHT: ReturnType<typeof bankOf> = { bank: 0, aside: [0, 0, 0] }

export function carriedAt(told: Told, t: number): Carried {
  const { rig, legs, manner, seed } = told
  const at = legs.at(t)
  const way = at.move?.kind === 'way' ? at.move : undefined
  const gait = way?.gait ?? GAITS.walk
  const going = way ? clamp(at.speed / way.pace.speed) : 0
  const slant = way?.slant ?? 1
  const sitting = legs.sitting(t)
  let feet = { left: legs.foot('left', t), right: legs.foot('right', t) }
  // Nobody shifts their weight for ease while a foot is about to leave.
  const both = clamp((Math.min(feet.left.load, feet.right.load) - 0.3) / 0.7)
  const still = told.idle ? (1 - going) * (1 - sitting.weight) * both : 0
  const ahead = forward(at.heading)
  const aside = leftward(at.heading)
  const beside = ({ ankle }: FootNow) => (ankle[0] - at.x) * aside[0] + (ankle[2] - at.z) * aside[2]
  const spread = spreadOf(rig, at, feet)
  // In a flight no foot carries, and the hips are over the way.
  const load = feet.left.load + feet.right.load
  const over =
    (beside(feet.left) * feet.left.load + beside(feet.right) * feet.right.load) / (load + 0.2 * (1 - clamp(load)))

  // Hips: over the foot that carries, turned with the leg in front, hanging to the side of the leg in the air.
  // Somebody who stands shifts their weight from one leg to the other.
  const shift = still * held(t, manner.shift, 1.8, seed, 'shift')
  const pelvis = pelvisOf(spread)
  const list = -3.5 * (feet.left.air - feet.right.air) * (0.4 + 0.6 * going) + 2.4 * shift
  // Against the push that gets them going, and against the one that stops them.
  const uphill = going * at.rise * slant
  const lean = going * gait.lean + clamp(LEANING * at.push * slant, -5, 9) + (uphill > 0 ? 26 : 4) * uphill
  const bow = sitting.bow * 48
  const { bank, aside: inside } = way && flies(gait) ? bankOf(told, t, at) : UPRIGHT
  const hips = times(yaw(at.heading + pelvis), times(roll(list - bank), pitch(0.25 * lean + 0.4 * bow)))
  const sideways = lerp(0.72, 0.45, going) * over + 0.03 * rig.scale * shift
  const along = rig.rest[0]![2] + still * 0.004 * drift(t, 3.1, seed, 'sway')
  let x = at.x + ahead[0] * along + aside[0] * sideways + inside[0]
  let z = at.z + ahead[2] * along + aside[2] * sideways + inside[2]
  const bob = bobOf({ at, gait, going }, rig.scale, rig.legLength)
  let free =
    (at.floor ?? legs.ground(at.x, at.z)) +
    rig.rest[0]![1] * Math.cos(bank * RAD) -
    (manner.sag + going * (gait.crouch + 0.17 * Math.abs(at.rise))) * rig.scale +
    bob
  if (sitting.on) {
    const seat = sitting.on
    const { seated, back, up, hanging } = seatingOf(told, t, seat, sitting.weight)
    const from: Vec3 = [x, free, z]
    x = lerp(x, seat.x, back)
    z = lerp(z, seat.z, back)
    free = lerp(free, seated, up)
    if (hanging) {
      const lift = (side: Side) =>
        lifted(feet[side], hanging[side], sitting.weight, from, [x, free, z], [seat.x, seated, seat.z])
      feet = { left: lift('left'), right: lift('right') }
    }
  }

  const heights = [free]
  for (const side of SIDES) {
    const leg = rig.legs[side]
    const foot = feet[side]
    const out = turned(hips, sub(rig.rest[leg.hip]!, rig.rest[0]!))
    const reach = lerp(0.996, gait.reach, going) * (leg.thigh + leg.shin)
    const far = Math.hypot(foot.ankle[0] - x - out[0], foot.ankle[2] - z - out[2])
    // A foot in the air holds nobody down.
    heights.push(foot.ankle[1] + reachUp(reach, far) - out[1] + 0.15 * rig.scale * foot.air)
  }
  const short = free - lowest(heights)
  return { at, gait, going, sitting, feet, ahead, aside, spread, pelvis, list, lean, bow, hips, x, z, free, short }
}

/** Seconds between two looks at how far the legs reach, how many of them each way count, and how many are averaged. */
const LOOK = 0.02
const AROUND = 2
const MEAN = 2

/**
 * The height of the hips: as low as both legs need. A foot that lands or leaves changes that at once, so the hips are
 * down for it a moment before and after: the most of what is needed around each look, then the mean of those. The
 * looks are at fixed seconds and only their weights follow `t`, else something short would flicker between two of them.
 */
export function heightAt(told: Told, t: number, now: Carried): number {
  const { legs } = told
  const edge = (AROUND + MEAN) * LOOK
  const busy = (second: number) => legs.at(second).move !== undefined || legs.sitting(second).weight > 0
  if (!busy(t) && !busy(t - edge) && !busy(t + edge)) return now.free - now.short
  const first = Math.floor(t / LOOK) - MEAN + 1
  const shorts = Array.from(
    { length: 2 * (MEAN + AROUND) },
    (_, i) => carriedAt(told, (first - AROUND + i) * LOOK).short,
  )
  let short = 0
  for (let i = 0; i < 2 * MEAN; i++) {
    const weight = (1 + Math.cos((Math.PI * (t / LOOK - first - i)) / MEAN)) / (2 * MEAN)
    short += weight * Math.max(...shorts.slice(i, i + 2 * AROUND + 1))
  }
  return now.free - short
}
