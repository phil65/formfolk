import { add, between, cross, dot, inverse, length, scaled, sub, times, turned, unit } from '../figure/math.js'
import type { Quat, Vec3 } from '../figure/types.js'
import { handAxes } from './hands.js'
import { PUTTING, TAKING } from './holding.js'
import { middle } from './limbs.js'
import { clamp, RAD } from './math.js'
import type { Stance } from './moments.js'
import type { Rig, Side } from './rig.js'
import { followed } from './shoulders.js'
import type { Heard } from './told.js'

/** How a hand stands against its forearm, in degrees. */
export interface Wrist {
  /** Up or down: above 0 back, below 0 towards the palm. */
  bent: number
  /** Above 0 towards the little finger, below 0 towards the thumb. */
  aside: number
  /**
   * About the forearm, from a hand held out to be shaken: above 0 outward (palm up), below 0 inward (palm down). 0 for
   * an arm that is almost straight, as the upper arm turns with the hand then.
   */
  turned: number
}
const WAYS = ['bent', 'aside', 'turned'] as const

/**
 * How far a wrist and a forearm go. Why these: docs/internals.md, "Checking". People differ by some degrees, so a few
 * over it (`SPARE`) are nothing, and neither is a peak of up to so many more that is over at once.
 */
const LIMITS: Wrist = { bent: 70, aside: 30, turned: 90 }
const SPARE = 3
const PEAK = { over: 10, seconds: 0.25 }

/** Degrees a hand is too far, in the way in which it is most so; 0 or less when all is well. */
export const over = (wrist: Wrist): number => Math.max(...WAYS.map((way) => Math.abs(wrist[way]) - LIMITS[way]))

/** What to say something about: how much too far each moment is, 0 where it is fine. */
export const tooFar = (wrists: readonly Wrist[]): number[] =>
  wrists.map((wrist) => (over(wrist) > SPARE ? over(wrist) : 0))

/** Whether a hand is only on its way past a limit, as wrists do for a moment. */
export const passing = ({ from, until, amount }: { from: number; until: number; amount: number }): boolean =>
  amount <= PEAK.over && until - from < PEAK.seconds

/** An elbow is bent enough to say how the forearm lies when the sine of its angle is at least this: from 30° to 150°. */
const BENT = 0.5

/** Reads the wrist of one side from where upper arm and forearm point and how the hand stands. */
type Reader = (upper: Vec3, fore: Vec3, hand: Quat) => Wrist
function reader(rig: Rig, side: Side): Reader {
  const { foreRest } = rig.arms[side]
  const { along, across, palm } = handAxes(rig.figure, side)
  const out = side === 'left' ? 1 : -1
  /** A forearm as the hand sees it: up or down and aside are measured apart. */
  const bends = (fore: Vec3): [number, number] => {
    const aside = Math.asin(clamp(dot(fore, across), -1, 1)) / RAD
    // A hand at a right angle to the side has no up or down any more.
    return [Math.abs(aside) > 60 ? 0 : Math.atan2(dot(fore, palm), dot(fore, along)) / RAD, aside]
  }
  const rest = bends(foreRest)
  return (upper, fore, hand) => {
    const [bent, aside] = bends(turned(inverse(hand), fore))
    // An elbow is a hinge. Its axis is where the palm faces when a hand is held out to be shaken.
    const hinge = scaled(cross(upper, fore), out)
    const flat = turned(between(turned(hand, foreRest), fore), turned(hand, palm))
    const angle = Math.atan2(dot(cross(hinge, flat), fore), dot(hinge, flat)) / RAD
    return { bent: bent - rest[0], aside: aside - rest[1], turned: length(hinge) < BENT ? 0 : -out * angle }
  }
}

const AT_REST: Wrist = { bent: 0, aside: 0, turned: 0 }

/**
 * The wrists of one side in all these moments. A hand that nothing turns lies as the forearm carries it (a `reach`, a
 * run): how the elbow bends for that is not its doing, and who writes orders can not change it.
 */
export function wristsIn(rig: Rig, side: Side, frames: readonly Stance[]): Wrist[] {
  const { arm, elbow, hand } = rig.arms[side]
  const read = reader(rig, side)
  return frames.map((frame) => {
    const own = times(inverse(frame.world(elbow)), frame.world(hand))
    if (Math.abs(own[3]) > 0.9999) return AT_REST
    const at = frame.place(elbow)
    return read(unit(sub(at, frame.place(arm))), unit(sub(frame.place(hand), at)), frame.world(hand))
  })
}

/** Ways an elbow may point, as how far out, up and forward: none goes up or across the body. */
const ELBOWS: readonly Vec3[] = [0, 0.5, 1]
  .flatMap((out) => [-1, -0.5, 0].flatMap((up) => [-1, -0.5, 0, 0.5].map((ahead): Vec3 => [out, up, ahead])))
  .filter((way) => length(way) > 0)

/** Where the arm would start in this pose if it pointed another way: its shoulder goes along with it (`Body`). */
function startsOf(rig: Rig, side: Side, frame: Stance): (way: Vec3) => Vec3 {
  const arm = rig.arms[side]
  const chest = frame.world(rig.parent[arm.shoulder]!)
  const [from, start] = [frame.place(arm.shoulder), frame.place(arm.arm)]
  const within = (way: Vec3): Vec3 => turned(inverse(chest), way)
  const led = followed(arm, within(turned(frame.world(arm.arm), arm.upperRest)))
  const own = turned(inverse(led), within(sub(start, from)))
  return (way) => add(from, turned(times(chest, followed(arm, within(way))), own))
}

/**
 * The `elbow` of a `HandPlace` with which wrist and forearm have most room, the hand staying where it is and as it is;
 * nothing when they go too far with every one.
 */
function elbowFor(rig: Rig, side: Side, frame: Stance): Vec3 | undefined {
  const { arm, hand, upper, fore } = rig.arms[side]
  const [shoulder, wrist, stands] = [frame.place(arm), frame.place(hand), frame.world(hand)]
  const chest = frame.world(rig.joint.spine_3)
  const read = reader(rig, side)
  const startFor = startsOf(rig, side, frame)
  let least = 0
  let best: Vec3 | undefined
  for (const [out, up, ahead] of ELBOWS) {
    const pole: Vec3 = [side === 'left' ? out : 0 - out, up, ahead]
    // Another elbow is another way of the upper arm, and the shoulder goes along with that.
    let start = shoulder
    let { middle: elbow, end } = middle(start, wrist, upper, fore, turned(chest, pole))
    for (let round = 0; round < 4; round++) {
      start = startFor(sub(elbow, start))
      ;({ middle: elbow, end } = middle(start, wrist, upper, fore, turned(chest, pole)))
    }
    const far = over(read(unit(sub(elbow, start)), unit(sub(end, elbow)), stands))
    if (far < least) [least, best] = [far, pole]
  }
  return best
}

/** In words how a hand is too far, the worst first. */
export function wristWords(wrists: readonly Wrist[]): { worst: number; words: string } {
  const most = WAYS.map((way) => {
    const angle = wrists.map((wrist) => wrist[way]).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a))
    return { way, angle: Math.round(angle), over: Math.abs(angle) - LIMITS[way] }
  })
  const found = most.filter((one) => one.over > SPARE).sort((a, b) => b.over - a.over)
  const said = {
    bent: (n: number) =>
      `bent ${Math.abs(n)}° ${n > 0 ? 'back' : 'towards the palm'} (a wrist goes about ${LIMITS.bent}°)`,
    aside: (n: number) =>
      `bent ${Math.abs(n)}° towards the ${n > 0 ? 'little finger' : 'thumb'} (a wrist goes about ${LIMITS.aside}°)`,
    turned: (n: number) =>
      `turned ${Math.abs(n)}° ${n > 0 ? 'outward, past palm up' : 'inward, past palm down'} (a forearm goes about ${LIMITS.turned}° from a hand held out to be shaken)`,
  }
  return { worst: Math.abs(found[0]!.angle), words: found.map((one) => said[one.way](one.angle)).join(' and ') }
}

/** What to do about it, by what turns the hand at that second: a thing on its way, else a gesture, else a thing they carry. */
export function wristAdvice({ rig, holds, gestures }: Heard, side: Side, t: number, frame: Stance): string {
  const { arm, elbow, hand } = rig.arms[side]
  const hold = holds.find(
    ({ side: its, from, start, taken, put }) =>
      its === side &&
      ((from && start <= t && t <= taken + TAKING.back) ||
        (put && put.start <= t && t <= put.down + PUTTING.open + PUTTING.back)),
  )
  if (hold) {
    return hold.carry === 'upright'
      ? `it is on its way to or from "${hold.thing}". Have them stand farther from its place, or let that be about as high as their chest`
      : `it is on its way to or from "${hold.thing}". Have them stand nearer to its place, or let that be lower: what is carried hanging is held from above`
  }
  const gesture = gestures.findLast(({ made, at, until }) => at <= t && t <= until && made.joints.includes(hand))
  if (!gesture) {
    return `they carry something in it while the arm goes elsewhere. Reach or point with the other hand, or put the thing down before`
  }
  const { joints } = gesture.made
  if (!joints.includes(arm) && !joints.includes(elbow)) {
    return `the gesture turns the hand and leaves the arm as it is. Turn the hand less, or give it a reach with palm and fingers, for which the arm goes along`
  }
  const way = elbowFor(rig, side, frame)
  const flipped = side === 'left' ? `; x the other way round in a gesture told with hand: "left"` : ''
  const better = way
    ? `give the gesture's reach for it another elbow (elbow: [${way.join(', ')}] does at ${Math.round(t * 100) / 100} s${flipped}), or change its palm or fingers`
    : `another elbow alone is not enough. Change palm or fingers in the gesture's reach for it, or put the hand elsewhere`
  return `${better}. If turns or aims move the hand, make those smaller`
}
