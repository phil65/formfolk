import { scaled, sub, turned } from '../figure/math.js'
import type { Pose } from '../figure/types.js'
import { type Grasp, graspOf, mountOf } from './grasp.js'
import type { Coming, Hold } from './holding.js'
import { clamp } from './math.js'
import { stanceIn } from './moments.js'
import type { Rig } from './rig.js'
import { over, type Wrist, wristsIn } from './wrists.js'

/**
 * Degrees a hand bends aside where it takes something or puts it down, before anything else gives way: a wrist goes 30°,
 * and on the way it is bent a little more than there.
 */
const EASY = 25
/** Degrees a hand slants at most against something that stands, and an elbow goes at most from where it usually is. */
const MOST = { slant: 50, lift: 90 }
const ROUNDS = 8
/** Degrees from one lift that is tried to the next. */
const STEP = 5

/** The way of a hand to a place and back: it sets off, is there after `reach`, has or lets go of the thing and leaves. */
export interface Way {
  start: number
  reach: number
  there: number
  leaves: number
}
/** The seconds that count: twice shortly before the hand is there, when a level one would be bent most, there, and after. */
const secondsOf = ({ start, reach, there, leaves }: Way): number[] => [
  start + 0.6 * reach,
  start + 0.8 * reach,
  there,
  leaves + 0.15,
]

/**
 * How a hand has a thing at a place so that the wrist can do it, by the poses somebody has on that way with a slant and a lift.
 * Something that stands lets the hand come in as steep as the forearm, only as far as that is needed. A handle that lies
 * across has the hand from above. Whatever is left then the elbow does: out and up as a rule, in for what is far aside.
 */
export function comingTo(rig: Rig, hold: Hold, way: Way, poseWith: (coming: Coming, t: number) => Pose): Coming {
  const { side, carry, thick, by, grasp } = hold
  const wristsWith = (coming: Coming): Wrist[] => {
    const stances = secondsOf(way).map((t) => stanceIn(rig, poseWith(coming, t)))
    return wristsIn(rig, side, stances)
  }
  const slanted = (slant: number): Grasp => ({ ...grasp, mount: mountOf(rig, side, carry, slant) })
  const slant =
    carry === 'upright'
      ? leastSlant((slant) => wristsWith({ grasp: slanted(slant), lift: 0 }).map(({ aside }) => aside))
      : 0
  const has = slant === 0 ? grasp : raised(graspOf(rig, side, thick, carry, slant), Math.max(by[1], grasp.low))
  return { grasp: has, lift: leastLift((lift) => Math.max(...wristsWith({ grasp: has, lift }).map(over))) }
}

/**
 * Fingers that point down go lower than those of a level hand, and through the table: so the hand has the thing higher up,
 * until they go no farther down it than `room`.
 */
function raised(grasp: Grasp, room: number): Grasp {
  const up = turned(grasp.mount, [0, 1, 0])
  return { ...grasp, at: sub(grasp.at, scaled(up, Math.max(0, grasp.low - room))) }
}

/** Degrees the fingers go down (below 0 up), so that the wrist is bent aside no more than is easy at any of these seconds. */
function leastSlant(asidesWith: (slant: number) => number[]): number {
  const level = asidesWith(0)
  // Below 0 is towards the thumb: a forearm that comes from above bends the hand that way.
  const down = -Math.min(...level) >= Math.max(...level) ? 1 : -1
  const most = (asides: number[]) => Math.max(...asides.map((aside) => -down * aside))
  let slant = 0
  let bent = most(level)
  // The wrist goes up as the fingers go down, and the forearm is less steep then: so a few times.
  for (let round = 0; round < ROUNDS && Math.abs(bent - EASY) > 0.5; round++) {
    slant = clamp(slant + bent - EASY, 0, MOST.slant)
    if (slant === 0) return 0
    bent = most(asidesWith(down * slant))
  }
  return down * slant
}

/** The least degrees, one way or the other, with which nothing is too far; where that is never so, the best there are. */
function leastLift(overWith: (lift: number) => number): number {
  let [best, least] = [0, overWith(0)]
  for (let lift = STEP; lift <= MOST.lift && least > 0; lift += STEP) {
    for (const way of [lift, -lift]) {
      const now = overWith(way)
      if (now < least) [best, least] = [way, now]
    }
  }
  return best
}
