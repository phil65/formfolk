import { sub, times, turned } from '../figure/math.js'
import type { Quat, Vec3 } from '../figure/types.js'
import { flies, type GaitShape, GAITS } from './gaits.js'
import type { PlaceNow, Sitting } from './legs.js'
import { clamp, forward, leftward, lerp, pitch, roll, yaw } from './math.js'
import { drift, held } from './noise.js'
import { type Side, SIDES } from './rig.js'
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

/** Degrees somebody leans into what makes them faster or slower, for a metre a second each second. */
const LEANING = 2.2

export function carriedAt(told: Told, t: number): Carried {
  const { rig, legs, manner, seed } = told
  const at = legs.at(t)
  const way = at.move?.kind === 'way' ? at.move : undefined
  const gait = way?.gait ?? GAITS.walk
  const going = way ? clamp(at.speed / way.pace.speed) : 0
  const slant = way?.slant ?? 1
  const sitting = legs.sitting(t)
  const feet = { left: legs.foot('left', t), right: legs.foot('right', t) }
  // Nobody shifts their weight for ease while a foot is about to leave.
  const both = clamp((Math.min(feet.left.load, feet.right.load) - 0.3) / 0.7)
  const still = told.idle ? (1 - going) * (1 - sitting.weight) * both : 0
  const ahead = forward(at.heading)
  const aside = leftward(at.heading)
  const seen = (foot: FootNow) => {
    const [dx, dz] = [foot.ankle[0] - at.x, foot.ankle[2] - at.z]
    return { ahead: dx * ahead[0] + dz * ahead[2], aside: dx * aside[0] + dz * aside[2] }
  }
  const left = seen(feet.left)
  const right = seen(feet.right)
  const spread = clamp((left.ahead - right.ahead) / rig.legLength, -1.2, 1.2)
  // In a flight no foot carries, and the hips are over the way.
  const load = feet.left.load + feet.right.load
  const over = (left.aside * feet.left.load + right.aside * feet.right.load) / (load + 0.2 * (1 - clamp(load)))

  // Hips: over the foot that carries, turned with the leg in front, hanging to the side of the leg in the air.
  // Somebody who stands shifts their weight from one leg to the other.
  const shift = still * held(t, manner.shift, 1.8, seed, 'shift')
  const pelvis = -7 * spread
  const list = -3.5 * (feet.left.air - feet.right.air) * (0.4 + 0.6 * going) + 2.4 * shift
  // Against the push that gets them going, and against the one that stops them.
  const uphill = going * at.rise * slant
  const lean = going * gait.lean + clamp(LEANING * at.push * slant, -5, 9) + (uphill > 0 ? 26 : 4) * uphill
  const bow = sitting.bow * 48
  const hips = times(yaw(at.heading + pelvis), times(roll(list), pitch(0.25 * lean + 0.4 * bow)))
  const sideways = lerp(0.72, 0.45, going) * over + 0.03 * rig.scale * shift
  const along = rig.rest[0]![2] + still * 0.004 * drift(t, 3.1, seed, 'sway')
  let x = at.x + ahead[0] * along + aside[0] * sideways
  let z = at.z + ahead[2] * along + aside[2] * sideways
  const bob = bobOf({ at, gait, going }, rig.scale, rig.legLength)
  let free =
    (at.floor ?? legs.ground(at.x, at.z)) +
    rig.rest[0]![1] -
    (manner.sag + going * (gait.crouch + 0.17 * Math.abs(at.rise))) * rig.scale +
    bob
  if (sitting.on) {
    const seat = sitting.on
    x = lerp(x, seat.x, sitting.weight)
    z = lerp(z, seat.z, sitting.weight)
    const seated = seat.height + rig.rest[0]![1] - rig.rest[rig.legs.left.hip]![1] + 0.085 * rig.scale
    free = lerp(free, seated, sitting.weight)
  }

  const heights = [free]
  for (const side of SIDES) {
    const leg = rig.legs[side]
    const foot = feet[side]
    const out = turned(hips, sub(rig.rest[leg.hip]!, rig.rest[0]!))
    const reach = lerp(0.996, gait.reach, going) * (leg.thigh + leg.shin)
    const far = Math.hypot(foot.ankle[0] - x - out[0], foot.ankle[2] - z - out[2])
    const up = Math.sqrt(Math.max(reach * reach - far * far, (0.45 * reach) ** 2))
    // A foot in the air holds nobody down.
    heights.push(foot.ankle[1] + up - out[1] + 0.15 * rig.scale * foot.air)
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
