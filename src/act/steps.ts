import { add, between, dot, scaled, sub, times, turned, unit } from '../figure/math.js'
import type { Quat, Vec3 } from '../figure/types.js'
import { flies, type Gait, GAITS, type GaitShape, type MannerShape } from './gaits.js'
import { clamp, forward, leftward, lerp, mix, near, pitch, RAD, slerp, smooth, span, yaw } from './math.js'
import type { Leg, Rig, Side } from './rig.js'
import {
  alongPath,
  bendOf,
  doneIn,
  type Pace,
  paceOver,
  type Path,
  pathThrough,
  type Place,
  shareOf,
  speedIn,
  whenDone,
} from './way.js'

/** Where a foot stands: its ankle, where its toes point in degrees, and how the ground under it has it stand. */
export interface Print {
  ankle: Vec3
  yaw: number
  on: Quat
}

/** One step of one foot: the seconds its heel leaves the floor, its toes leave it, its heel lands, it stands again. */
export interface Swing {
  times: readonly [number, number, number, number]
  from: Print
  to: Print
  /** Degrees the foot is tipped at the toes' push, and when the heel lands. */
  off: number
  strike: number
  /** Metres the ankle is lifted on the way. */
  lift: number
  /** How the heel comes up (`heelUp`): 2 is slow at first and fastest when the toes leave. */
  push: number
  /** How much of a run's flight is in it, 0 (or none) to 1. */
  flown?: number
  /** Set down without a thud, as in a step on the spot. */
  soft?: boolean
  /** A step backwards: one from `to` to `from` read from its end, so `off` is how it lands and `strike` how it leaves. */
  back?: boolean
  /** The second from which the weight goes over to the other foot, when that is before the heel leaves. */
  lead?: number
}

/** A foot at one second. */
export interface FootNow {
  ankle: Vec3
  yaw: number
  /** How it would stand on the ground, and degrees it is tipped from that: heel up is positive. The toes have their own. */
  on: Quat
  pitch: number
  toes: number
  /** How much weight is on it, 0 to 1, and how far it is off the floor, 0 to 1. */
  load: number
  air: number
}

export type Ground = (x: number, z: number) => number

export interface WayMove {
  kind: 'way'
  from: number
  /** The second the body gets going; before that only the weight goes over to one foot. */
  leaves: number
  to: number
  start: Place
  end: Place
  path: Path
  pace: Pace
  gait: GaitShape
  gaitName: Gait
  /** Metres at which the feet land one after the other, from 0 on, and metres of the longest step between them. */
  marks: readonly number[]
  step: number
  /** How high the ground is at each of the marks, and how it rises in each of the steps, metres a metre. */
  heights: readonly number[]
  climbs: readonly number[]
  /** Metres the body is before its pace at each of the marks: who goes aside is quick to get over the foot that landed. */
  early?: readonly number[]
  /** How much of the way is ahead of them: 1 all of it, 0 none (aside), -1 when they go backwards. */
  slant: number
}

export interface TurnMove {
  kind: 'turn'
  from: number
  to: number
  start: Place
  end: Place
}

export type Move = WayMove | TurnMove

/** How many steps are done after some metres of a way, and how many metres after some steps. */
export const stepsAt = (marks: readonly number[], metres: number): number => {
  let k = 1
  while (k < marks.length - 1 && marks[k]! < metres) k++
  return k - 1 + (metres - marks[k - 1]!) / (marks[k]! - marks[k - 1]!)
}
/** How the ground rises after some steps, evenly from one step to the next. */
const climbAt = (climbs: readonly number[], steps: number): number => {
  const at = clamp(steps - 0.5, 0, climbs.length - 1)
  const k = Math.floor(at)
  return lerp(climbs[k]!, climbs[Math.min(k + 1, climbs.length - 1)]!, at - k)
}
export const metresAt = (marks: readonly number[], steps: number): number => {
  const k = clamp(Math.floor(steps), 0, marks.length - 2)
  return marks[k]! + (steps - k) * (marks[k + 1]! - marks[k]!)
}

/** Where a move has somebody at a second, and how they move there. */
export interface PlaceIn extends Place {
  speed: number
  /** How fast the speed changes, in metres a second each second. */
  push: number
  /** Metres of the way done. */
  done: number
  /** How the ground rises where they head, metres a metre, and how high it is under them: evenly, also on stairs. */
  rise: number
  floor?: number
}

export function placeIn(move: Move, t: number): PlaceIn {
  if (move.kind === 'turn') {
    // Even in the middle: the feet come round in even steps, and the body stays between them.
    const x = span(t, move.from, move.to)
    const heading = lerp(move.start.heading, move.end.heading, shareOf(x, 0.25))
    return { x: move.start.x, z: move.start.z, heading, speed: 0, push: 0, rise: 0, done: 0 }
  }
  const { path, pace, start, leaves, marks, heights, climbs, early } = move
  const done = doneIn(pace, t - leaves)
  const steps = stepsAt(marks, done)
  const k = clamp(Math.floor(steps), 0, heights.length - 2)
  const at = alongPath(path, done + (early ? lerp(early[k]!, early[k + 1]!, smooth(steps - k)) : 0))
  // The body comes round from where it faced over the first half metre.
  const heading = lerp(start.heading, at.heading, smooth(done / Math.min(0.5, path.total)))
  const floor = lerp(heights[k]!, heights[k + 1]!, steps - k)
  return { x: at.x, z: at.z, heading, ...speedIn(pace, t - leaves), done, rise: climbAt(climbs, steps), floor }
}

/** The steepest a sole follows the ground, as a rise a metre. */
const STEEPEST = 0.6

/** The rise under a foot along a direction: over an edge, as on stairs, it is level. */
function riseAt(ground: Ground, x: number, z: number, [dx, , dz]: Vec3, far: number): number {
  const here = ground(x, z)
  const ahead = (ground(x + dx * far, z + dz * far) - here) / far
  const behind = (here - ground(x - dx * far, z - dz * far)) / far
  if (ahead * behind <= 0) return 0
  return clamp(Math.abs(ahead) < Math.abs(behind) ? ahead : behind, -STEEPEST, STEEPEST)
}

/** A foot that stands `out` metres to the left of a place, as far behind it as at rest and flat on the ground there. */
export function printOn(rig: Rig, leg: Leg, place: Place, out: number, ground: Ground): Print {
  const left = leftward(place.heading)
  const ahead = forward(place.heading)
  const back = rig.rest[leg.foot]![2]
  const x = place.x + left[0] * out + ahead[0] * back
  const z = place.z + left[2] * out + ahead[2] * back
  const [up, aside] = [riseAt(ground, x, z, ahead, 0.1), riseAt(ground, x, z, left, 0.05)]
  const normal = sub([0, 1, 0], add(scaled(ahead, up), scaled(left, aside)))
  const slope = between([0, 1, 0], normal)
  const ankle = add([x, ground(x, z), z], turned(slope, [0, leg.ankle, 0]))
  return { ankle, yaw: place.heading, on: times(slope, yaw(place.heading)) }
}

/** Both feet side by side at a place. */
export function standing(rig: Rig, place: Place, ground: Ground, width: number): Record<Side, Print> {
  const print = (leg: Leg, out: number) => printOn(rig, leg, place, out, ground)
  return { left: print(rig.legs.left, width), right: print(rig.legs.right, -width) }
}

/** Metres between the ankles' middle and each ankle when somebody stands. */
export const standWidth = (rig: Rig): number => Math.abs(rig.rest[rig.legs.left.hip]![0]) * 0.95

export const other = (side: Side): Side => (side === 'left' ? 'right' : 'left')

export interface Planned<M extends Move> {
  move: M
  swings: Record<Side, Swing[]>
  prints: Record<Side, Print>
}

export interface WayOrder {
  from: number
  /** x and z of where to go, the points on the way first. */
  through: readonly (readonly [number, number])[]
  gait: Gait
  shape: GaitShape
  manner: MannerShape
  speed?: number
  /** Seconds the way takes in place of a speed, and those of them a turn towards it took before (`from` is after it). */
  seconds?: number | undefined
  turned?: number
  /** The foot that came down last in a turn just before: the weight is on its way to it, and the other one goes first. */
  stays?: Side
  /** They face all the time where they face now. */
  unturned?: boolean
  ground: Ground
}

/** Metres a second each second that shoes hold a runner to the side: who goes round a corner is slower. */
const GRIP = 6

/** Leg lengths the hips go while one foot of a runner is down: more would overstretch the leg. */
const STANCE = 0.84
/** Leg lengths a runner's hips are before a foot at most when its toes leave. */
const BEHIND = 0.52

/** Seconds from step to step for which a runner's foot has all the time it needs to come up and down; quicker is less. */
const BEAT = 0.33

/** The times of a step (`GaitShape.phases`) for its length in leg lengths: long steps of a run are longer flights. */
function phasesFor(shape: GaitShape, length: number): GaitShape['phases'] {
  const { phases } = shape
  if (!flies(shape)) return phases
  const share = Math.min(1, STANCE / ((2 + phases[1] - phases[2]) * length))
  const [heelOff, toesOff, strike, flat] = phases
  return [(heelOff + 2) * share - 2, (toesOff + 2) * share - 2, strike * share, flat * share]
}

/** How long steps get at a share of the full speed, against the longest of them. */
const shorter = (share: number): number => lerp(0.35, 1, share)

/**
 * Metres at which the feet land one after the other: shorter steps where somebody is slower, the last one at the end.
 * `lengthAt` says how long a step is whose middle is so many metres on the way, `stride` how long the longest is, and
 * `half` how far on that middle is about, from where the step begins.
 */
export function marksOver(
  pace: Pace,
  stride: number,
  lengthAt = (metres: number) => stride * shorter(speedIn(pace, whenDone(pace, metres)).speed / pace.speed),
  half: (from: number) => number = () => 0.4 * stride,
): number[] {
  const { total } = pace
  const marks = [0]
  while (marks.at(-1)! < total) {
    const from = marks.at(-1)!
    // As fast as they are in the middle of the step.
    marks.push(from + lengthAt(Math.min(from + half(from), (from + total) / 2)))
  }
  // One step less when the last one would be a small part of a step, and all of them a little longer or shorter.
  const last = marks.at(-1)! - marks.at(-2)!
  if (marks.length > 2 && total - marks.at(-2)! < 0.2 * last) marks.pop()
  const share = total / marks.at(-1)!
  return marks.map((metres, k) => (k === marks.length - 1 ? total : metres * share))
}

/** Seconds somebody of usual size who walks takes to put the weight on one foot, before the other one steps out. */
const LEAD = 0.5

/** The slowest speed there is, and the fastest that still looks like its gait, in usual walking speeds: 2 m/s for a walk. */
const SLOWEST = 0.05
/** Slower than this against a usual walk nobody runs: who is told to walks at that speed. */
const SLOWEST_RUN = 1.2
const briskest = (shape: GaitShape): number => (flies(shape) ? 1.25 * shape.speed : 1.6)
const round = (n: number) => String(Math.round(n * 100) / 100)

/** Seconds a way shall take from getting going, those a turn or a shift of weight took before, the fastest it can be gone, and how a message names it. */
interface Timing {
  seconds: number
  turned?: number
  wait?: number
  fastest: number
  what: string
  /** What else to write to be there in that many seconds. */
  faster?: (seconds: number) => string
}

/** The least seconds a way can take, and at what speed: faster takes longer to get going and to stop. */
function quickestOf(fastest: number, paceAt: (speed: number) => Pace): { speed: number; seconds: number } {
  let quickest = { speed: fastest, seconds: paceAt(fastest).seconds }
  for (let i = 0; i <= 60; i++) {
    const speed = SLOWEST * (fastest / SLOWEST) ** (i / 60)
    const { seconds } = paceAt(speed)
    if (seconds < quickest.seconds - 1e-9) quickest = { speed, seconds }
  }
  return quickest
}

/** The speed at which a way takes the seconds somebody asked for. */
export function speedFor(timing: Timing, paceAt: (speed: number) => Pace): number {
  const { seconds, turned = 0, wait = 0, fastest, what, faster } = timing
  const before = turned + wait
  const taking = (speed: number) => paceAt(speed).seconds
  const quickest = quickestOf(fastest, paceAt)
  const turn = turned ? ` (${round(turned)} s of them the turn towards it)` : ''
  if (seconds < quickest.seconds - 1e-6) {
    throw new Error(
      `${what} takes at least ${round(quickest.seconds + before + 0.005)} s${turn}, not ${round(seconds + before)}: write more seconds${faster?.(seconds) ?? ''}, or leave seconds out for the gait's own speed`,
    )
  }
  if (seconds > taking(SLOWEST) + 1e-6) {
    throw new Error(
      `${what} takes at most ${round(taking(SLOWEST) + before - 0.005)} s${turn}, not ${round(seconds + before)}: write fewer seconds, and a later at if they should wait before`,
    )
  }
  let [slow, fast] = [SLOWEST, quickest.speed]
  for (let i = 0; i < 60; i++) {
    const middle = (slow + fast) / 2
    if (taking(middle) > seconds) slow = middle
    else fast = middle
  }
  return fast
}

/** How high the ground is at each of the marks of a way, and how it rises between them. */
export function climbsOver(path: Path, marks: readonly number[], ground: Ground) {
  const heights = marks.map((metres) => {
    const { x, z } = alongPath(path, metres)
    return ground(x, z)
  })
  const climbs = heights
    .slice(1)
    .map((high, k) => clamp((high - heights[k]!) / (marks[k + 1]! - marks[k]!), -STEEPEST, STEEPEST))
  return { heights, climbs }
}

/** A way and the steps along it. */
export function planWay(rig: Rig, start: Place, prints: Record<Side, Print>, order: WayOrder): Planned<WayMove> {
  const { manner, ground, from } = order
  const path = pathThrough([[start.x, start.z], ...order.through], start.heading)
  if (order.unturned) path.headings.fill(start.heading)
  const total = path.total
  const inseam = rig.figure.measures.inseam
  const usual = 1.25 * Math.sqrt(inseam / 0.8)
  const steep = steepness(path, ground)
  const size = Math.sqrt(rig.scale)
  // Nobody is at full speed at once, nor stands at once: it takes one or two steps, more when they run.
  const paceAt = (speed: number, running = flies(order.shape)): Pace => {
    const [up, down] = [0.85 + 0.4 * (speed / usual), 1.45 + 0.35 * (speed / usual)]
    const least = size * (0.9 + 0.4 * Math.min(1, total / inseam))
    // Out of a turn a walker is on their feet already and gets going at once.
    return paceOver(
      total,
      speed,
      size * Math.min(2.6, up) * (order.stays && !running ? 0.7 : 1),
      size * Math.min(3.2, down),
      least,
    )
  }
  const natural = (usual * order.shape.speed * manner.speed) / (1 + 1.2 * steep)
  /** The fastest that somebody gets round the tightest bend of the way; an easy jog gets round any. */
  const cornering = flies(order.shape)
    ? Math.max(1.4 * usual, Math.sqrt(GRIP / Math.max(bendOf(path), 1e-6)))
    : Infinity
  const wanted =
    order.seconds === undefined
      ? (order.speed ?? Math.min(natural, cornering))
      : speedFor(
          {
            ...{ seconds: order.seconds, turned: order.turned ?? 0 },
            fastest: usual * briskest(order.shape),
            what: `A way of ${round(total)} m at a ${order.gait}`,
            // A faster gait helps only where the way is long enough to get going.
            faster: (seconds) => {
              const swifter = (Object.keys(GAITS) as Gait[]).find(
                (gait) =>
                  GAITS[gait].speed > order.shape.speed &&
                  quickestOf(usual * briskest(GAITS[gait]), (speed) => paceAt(speed, flies(GAITS[gait]))).seconds <=
                    seconds,
              )
              return swifter ? `, a faster gait (gait: "${swifter}")` : ''
            },
          },
          paceAt,
        )
  const quick = wanted / usual
  const shape = flies(order.shape) && quick < SLOWEST_RUN ? GAITS.walk : order.shape
  const runs = flies(shape)
  const pace = paceAt(wanted)
  // Faster is longer steps only as far as legs reach, then quicker ones: a runner's grow by half from a jog to a run, and
  // by a third more to a sprint.
  const longest = (runs ? 2.6 : 1.02) * rig.legLength
  const strideOf = (speed: number) => {
    const legs = runs ? 0.79 * (speed / usual) ** 0.69 : 0.55 + 0.33 * (speed / usual)
    return Math.min(longest, inseam * legs * manner.step) / (1 + 0.8 * steep)
  }
  const stride = strideOf(pace.speed)
  const speedAt = (metres: number) => speedIn(pace, whenDone(pace, metres)).speed
  /** How much of its flight a run has some metres on its way: steps slower than a jog's are walked. */
  const flight = (metres: number) =>
    smooth(span(speedAt(metres) / Math.min(wanted, usual * Math.min(shape.speed, GAITS.jog.speed)), 0.4, 0.95))
  /** The longest step without a flight: both feet are down then, and the hips are between them. */
  const walked = 0.75 * rig.legLength
  const least = shorter(0) * strideOf(Math.min(pace.speed, usual * GAITS.jog.speed))
  const lengthAt = (metres: number) => {
    const speed = speedAt(metres)
    // Runners step as long as their speed of the moment asks for, else a sprint would begin with lunges.
    const own = runs ? Math.max(least, strideOf(speed)) : stride * shorter(speed / pace.speed)
    return Math.min(own, lerp(walked, Math.max(walked, runs ? own : stride), flight(metres)))
  }
  // A sprint's first steps are far shorter than its longest, and so is the way to their middle.
  const half = (from: number) => 0.4 * lengthAt(from + 0.4 * lengthAt(from))
  const marks = runs ? marksOver(pace, stride, lengthAt, half) : marksOver(pace, stride, lengthAt)
  const count = marks.length - 1
  const { heights, climbs } = climbsOver(path, marks, ground)
  const step = Math.max(...marks.slice(1).map((metres, k) => metres - marks[k]!))
  /** The last foot comes to the other one shortly before the end, however long the steps of a runner were. */
  const closes = Math.min(step, rig.legLength)
  const when = (metres: number) => from + whenDone(pace, metres)
  const phases = phasesFor(shape, step / rig.legLength)
  const lengthOf = (k: number) => marks[clamp(k, 1, count)]! - marks[clamp(k, 1, count) - 1]!
  /** The times of a step for the one that ends at mark `k`: a short one on the way to full speed has less of a flight. */
  const phasesTo = (k: number) => phasesFor(shape, lengthOf(k) / rig.legLength)
  const end: Place = { ...alongPath(path, total), heading: path.headings.at(-1)! }
  const wide = standWidth(rig)
  const narrow = Math.min(wide, shape.width * rig.scale)

  const printAt = (side: Side, metres: number, last: boolean): Print => {
    const at = alongPath(path, metres)
    const heading = last ? end.heading : lerp(start.heading, at.heading, smooth(metres / Math.min(0.5, total)))
    const out = (side === 'left' ? 1 : -1) * (last ? wide : narrow)
    return printOn(rig, rig.legs[side], { x: at.x, z: at.z, heading }, out, ground)
  }

  // The foot that is behind goes first; of two side by side, the one on the side the way bends to.
  const ahead = alongPath(path, marks[1]!)
  const along = (print: Print) =>
    (print.ankle[0] - start.x) * (ahead.x - start.x) + (print.ankle[2] - start.z) * (ahead.z - start.z)
  const lead = along(prints.left) - along(prints.right)
  const bend = near(0, ahead.heading - start.heading)
  let side: Side = order.stays
    ? other(order.stays)
    : Math.abs(lead) > 0.02 * step
      ? lead < 0
        ? 'left'
        : 'right'
      : bend > 4
        ? 'left'
        : 'right'

  const swings: Record<Side, Swing[]> = { left: [], right: [] }
  const now = { ...prints }
  const shift = Math.min(LEAD * size * quick ** -0.4, 0.4 * pace.seconds)
  for (let k = 1; k <= count + 1; k++) {
    const closing = k > count
    const metres = marks[Math.min(k, count)]!
    const to = printAt(side, metres, k >= count)
    // A foot leaves and lands as fast as they are then.
    const fast = flight(metresAt(marks, k - 0.5))
    const leaving = flight(metresAt(marks, k - 1.5))
    const [leaves, lands] = [phasesTo(k - 1), phasesTo(k)]
    const [heelOff, toesOff, strike, flat] = GAITS.walk.phases.map((phase, i) =>
      i < 2 ? lerp(phase, leaves[i]!, leaving) : lerp(phase, lands[i]!, fast),
    )
    const at = (steps: number) => when(metresAt(marks, steps))
    // A runner's foot goes before the leg behind gets too long for a long step, also where they still half walk.
    // The last one goes sooner: the body hardly moves on any more, and would hang low between the feet until it leaves.
    const behind = (closing ? 0.7 : 1) * BEHIND * rig.legLength
    const gone = runs ? Math.min(toesOff!, behind / lengthOf(k - 1) - 2) : toesOff!
    const t: [number, number, number, number] = closing
      ? [at(k + heelOff!), at(k + gone), when(total - 0.07 * closes), when(total - 0.015 * closes)]
      : [at(k + heelOff!), at(k + gone), at(k + strike!), at(k + flat!)]
    // Uphill the leg behind is the long one: its heel comes up early. Downhill the foot in front lands close.
    const far = Math.hypot(to.ankle[0] - now[side].ankle[0], to.ankle[2] - now[side].ankle[2])
    const climb = clamp((to.ankle[1] - now[side].ankle[1]) / (far || 1), -0.4, 0.4)
    // Out of a turn the weight is on the foot that stays already, and the other one goes on.
    if (k === 1)
      [t[0], t[1]] = order.stays
        ? [from + 0.02 * shift, from + (flies(shape) ? 0.4 : 0.3) * shift]
        : [from + 0.5 * shift, from + shift]
    // The heel of the foot that carries first stays down until the body is before it.
    if (k === 2) t[0] = Math.max(t[0], Math.min(at(0.25), t[1] - 0.15))
    const long = clamp(far / (1.2 * stride))
    // Who gets up to a sprint has the feet low over the floor at first.
    const high = Math.min(1, speedAt(metresAt(marks, k - 0.5)) / Math.min(wanted, usual * shape.speed))
    // Whatever the speed, a foot leaves, swings and comes down in time, and in a walk not before the other one is down.
    // Quick steps of a runner leave less time for that, else a foot would stand while the body is long past it.
    const tight = runs ? Math.min(1, (at(Math.min(k, count)) - at(Math.min(k, count) - 1)) / BEAT) : 1
    t[0] = Math.max(t[0], swings[side].at(-1)?.times[3] ?? 0)
    if (leaving === 0 || !flies(shape)) t[1] = Math.max(t[1], (swings[other(side)].at(-1)?.times[2] ?? 0) + 0.03)
    t[1] = Math.max(t[1], t[0] + 0.05 * tight)
    t[2] = Math.max(t[2], t[1] + 0.12 * tight)
    t[3] = Math.max(t[3], t[2] + 0.04 * tight)
    swings[side].push({
      ...{ times: t, from: now[side], to },
      off: shape.off * Math.max(0.3, closing ? Math.min(1, 1.35 * long) : long) * (1 - Math.max(0, -climb)),
      strike: shape.strike * Math.max(0.3, long) * (closing ? 0.4 : 1) * (1 - 1.5 * Math.abs(climb)),
      lift: lerp(GAITS.walk.lift, shape.lift, fast * high) * rig.scale * manner.lift * (0.6 + 0.4 * long),
      push: 2.2 - 2.4 * Math.max(0, climb),
      ...(flies(shape) && { flown: fast }),
      ...(k === 1 && { lead: from }),
    })
    now[side] = to
    side = other(side)
  }
  const to = Math.max(from + pace.seconds, swings.left.at(-1)?.times[3] ?? 0, swings.right.at(-1)?.times[3] ?? 0)
  const move: WayMove = {
    ...{ kind: 'way', from, leaves: from, to, start, end, path, pace, marks, step, heights, climbs, slant: 1 },
    ...{ gait: { ...shape, phases }, gaitName: order.gait },
  }
  return { move, swings, prints: now }
}

/** How steep a way is, up or down, as a rise a metre. */
export function steepness(path: Path, ground: Ground): number {
  const parts = 12
  const heights = Array.from({ length: parts + 1 }, (_, i) => {
    const { x, z } = alongPath(path, (path.total * i) / parts)
    return ground(x, z)
  })
  const climbed = heights.slice(1).reduce((sum, height, i) => sum + Math.abs(height - heights[i]!), 0)
  return Math.min(1, climbed / path.total)
}

/** Heel and tip of the toes of a foot, on the ground. */
function sole(leg: Leg, print: Pick<Print, 'ankle' | 'yaw'>): [Vec3, Vec3] {
  const reach = Math.hypot(leg.toeFrom[0], leg.toeFrom[2])
  const end = (z: number): Vec3 => {
    const at = add(print.ankle, turned(yaw(print.yaw), [(leg.toeFrom[0] * z) / reach, 0, z]))
    return [at[0], 0, at[2]]
  }
  return [end(leg.heelFrom[2]), end(1.45 * reach)]
}

/** Metres between two lines on the ground. */
function apart([a, b]: readonly [Vec3, Vec3], [c, d]: readonly [Vec3, Vec3]): number {
  const cross = (o: Vec3, p: Vec3, q: Vec3) => (p[0] - o[0]) * (q[2] - o[2]) - (p[2] - o[2]) * (q[0] - o[0])
  if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return 0
  const to = (p: Vec3, from: Vec3, end: Vec3) => {
    const [x, z] = [end[0] - from[0], end[2] - from[2]]
    const u = clamp(((p[0] - from[0]) * x + (p[2] - from[2]) * z) / (x * x + z * z || 1))
    return Math.hypot(p[0] - from[0] - x * u, p[2] - from[2] - z * u)
  }
  return Math.min(to(a, c, d), to(b, c, d), to(c, a, b), to(d, a, b))
}

/** Metres the middle lines of two feet keep apart in a turn: the width of a shoe. */
export const footRoom = (rig: Rig): number => 0.68 * Math.hypot(rig.legs.left.toeFrom[0], rig.legs.left.toeFrom[2])

/** How far apart the middle lines of two feet are that stand or swing at these places. */
export const footGap = (rig: Rig, left: Pick<Print, 'ankle' | 'yaw'>, right: Pick<Print, 'ankle' | 'yaw'>): number =>
  apart(sole(rig.legs.left, left), sole(rig.legs.right, right))

/** Shares of the way of a foot in the air at which it needs room. */
const ON_THE_WAY = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1]

/** When the toes of a turning foot leave, land and stand, in the time from one step to the next: most of it in the air. */
const [LEAVES, LANDS, STANDS] = [0.32, 0.86, 1.18]

/** Where a turning foot may land instead of at its place, the nearest first: shoe widths out and along. */
const NEARBY: [number, number][] = Array.from({ length: 21 }, (_, i) => i * 0.15)
  .flatMap((out) => Array.from({ length: 41 }, (_, j): [number, number] => [out, (j - 20) * 0.15]))
  .sort((a, b) => Math.hypot(...a) - Math.hypot(...b))

/** Degrees a foot opens against the other at most, in one step of a turn: a quarter of the way round. */
const OPENS = 92
/** Degrees somebody turns with one step of each foot. */
const SMALL = 61

/** A turn on the spot, with steps when it is more than a glance. */
export function planTurn(
  rig: Rig,
  start: Place,
  prints: Record<Side, Print>,
  order: {
    from: number
    heading: number
    seconds?: number
    /** A way follows: the foot that would come round last stays, and its first step is that of the way. */
    goesOn?: boolean
    ground: Ground
  },
): Planned<TurnMove> {
  const by = order.heading - start.heading
  const seconds = order.seconds ?? 0.5 + Math.abs(by) / 120
  const end: Place = { ...start, heading: order.heading }
  const swings: Record<Side, Swing[]> = { left: [], right: [] }
  const now = { ...prints }
  if (Math.abs(by) >= 12) {
    // One foot opens towards where they turn, the other follows it; once for a small turn, twice for any other.
    const pairs = Math.abs(by) > SMALL ? 2 : 1
    // The weight still goes over to a foot while the other one leaves: no step ends with a jerk.
    const steps = 2 * pairs - (order.goesOn ? 1 : 0)
    const slot = seconds / (steps - 1 + STANDS)
    const first: Side = by > 0 ? 'left' : 'right'
    // The first pair turns more than the last, as far as a foot opens against the other.
    const headingOf = (pair: number) =>
      pair === pairs ? order.heading : start.heading + Math.sign(by) * Math.min(OPENS, Math.abs(by) / (pairs - 0.3))
    /** Step `i` to its place, or so many shoe widths out and along the way they face then. */
    const stepTo = (i: number, from: Print, [out, along]: readonly [number, number] = [0, 0]): Swing => {
      const [heading, t0, wide] = [headingOf((i >> 1) + 1), order.from + i * slot, footRoom(rig)]
      const ahead = forward(heading)
      const at = { x: start.x + ahead[0] * along * wide, z: start.z + ahead[2] * along * wide, heading }
      return {
        times: [t0, t0 + LEAVES * slot, t0 + LANDS * slot, t0 + STANDS * slot],
        ...{ from, to: standing(rig, at, order.ground, standWidth(rig) + out * wide)[i % 2 ? other(first) : first] },
        ...{ off: 28, strike: 0, push: 2, lift: 0.075 * rig.scale, soft: true },
      }
    }
    /** The least room between the shoes while a foot is on its way, the other one standing. */
    const room = (side: Side, swing: Swing, stand: Record<Side, Print>) => {
      const gaps = ON_THE_WAY.map((share) => {
        const t = lerp(swing.times[1], swing.times[2], share)
        const both = { ...stand, [side]: footAt(rig.legs[side], [swing], swing.from, t) }
        return footGap(rig, both.left, both.right)
      })
      return Math.min(...gaps)
    }
    const enough = 1.05 * footRoom(rig)
    for (let i = 0; i < steps; i++) {
      const side = i % 2 ? other(first) : first
      // Side by side the heels of an opened foot and the other would meet, and the way of one may lead through the
      // other: then it lands a little farther out or along, at the nearest place that leaves room. A foot that another
      // step follows also leaves that one room to land at its own place, so that they end standing as they always do.
      let [swing, most] = [stepTo(i, now[side]), 0]
      for (const where of NEARBY) {
        const tried = stepTo(i, now[side], where)
        let gap = room(side, tried, now)
        if (gap >= enough && i + 1 < steps) {
          const then = { ...now, [side]: tried.to }
          gap = Math.min(gap, room(other(side), stepTo(i + 1, now[other(side)]), then))
        }
        if (gap > most) [swing, most] = [tried, gap]
        if (most >= enough) break
      }
      swings[side].push(swing)
      now[side] = swing.to
    }
  }
  return { move: { kind: 'turn', from: order.from, to: order.from + seconds, start, end }, swings, prints: now }
}

/** The ankle of a foot that is tipped by `degrees` about a point of its sole that stays where the print has it. */
function pivoted(print: Print, from: Vec3, degrees: number): Vec3 {
  const fixed = add(print.ankle, turned(print.on, from))
  return sub(fixed, turned(times(print.on, pitch(degrees)), from))
}

/** Where a foot is while it is tipped about its toes or its heel, and metres a second its ankle moves with that. */
function rolling(print: Print, from: Vec3, degrees: number, rate: number): { at: Vec3; speed: Vec3 } {
  const at = pivoted(print, from, degrees)
  return { at, speed: scaled(sub(pivoted(print, from, degrees + 1), at), rate) }
}

/**
 * How the heel comes up over the toes and the sole comes down over the heel, as shares of the time that takes. The heel is
 * fastest when the toes leave, the sole falls fast and settles.
 */
const heelUp = (u: number, push: number): number => clamp(u) ** push
const soleUp = (u: number): number => (1 - clamp(u)) ** 2
/** Degrees a second a foot turns at most when it leaves or lands; a runner's leaves twice as fast. */
const FASTEST = 450

/** Between two values, from one speed to another (for the whole of the way). */
function eased(a: number, b: number, from: number, to: number, w: number): number {
  const [ww, www] = [w * w, w * w * w]
  return (2 * www - 3 * ww + 1) * a + (www - 2 * ww + w) * from + (3 * ww - 2 * www) * b + (www - ww) * to
}

/** Degrees the toes are tipped when the joint they hang on is `high` metres over where it stands: their tip leaves last. */
function toesAt(leg: Leg, high: number, degrees: number): number {
  if (degrees <= 0) return degrees
  const long = 0.45 * Math.hypot(leg.toeFrom[0], leg.toeFrom[2])
  return Math.min(degrees, Math.asin(clamp(high / long)) / RAD)
}

const flatOn = (print: Print): FootNow => ({ ...print, pitch: 0, toes: 0, load: 1, air: 0 })

/** Where a foot is at a second: standing on its last print, or on its way to the next. */
export function footAt(leg: Leg, swings: readonly Swing[], first: Print, t: number): FootNow {
  let swing: Swing | undefined
  for (let i = swings.length - 1; i >= 0; i--) {
    if ((swings[i]!.lead ?? swings[i]!.times[0]) <= t) {
      swing = swings[i]
      break
    }
  }
  if (!swing) return flatOn(first)
  const [t0, t1, t2, t3] = swing.times
  const { from, to } = swing
  if (t >= t3) return flatOn(to)
  if (swing.back) return backed(leg, swing, t)
  if (t < t1) {
    // The heel comes up over the toes, which stay.
    const u = (t - t0) / (t1 - t0)
    const degrees = swing.off * (swing.soft ? smooth(u) : heelUp(u, swing.push))
    const load =
      swing.lead === undefined ? 1 - 0.7 * smooth(u) : 1 - smooth((t - swing.lead) / (0.85 * (t1 - swing.lead)))
    return { ...from, ankle: pivoted(from, leg.toeFrom, degrees), pitch: degrees, toes: 0, load, air: 0 }
  }
  if (t >= t2) {
    // The heel is down, the sole follows.
    const u = (t - t2) / (t3 - t2)
    const degrees = -swing.strike * (swing.soft ? 1 - smooth(u) : soleUp(u))
    const ankle = pivoted(to, leg.heelFrom, degrees)
    return { ...to, ankle, pitch: degrees, toes: degrees, load: 0.3 + 0.7 * smooth(u), air: 0 }
  }
  const w = (t - t1) / (t2 - t1)
  const foot = swing.soft ? stepped(leg, swing, w) : swung(leg, swing, w)
  // What is left of the weight at the push, and what the landing begins with: none after a start, which gave it away before.
  const load = swing.lead !== undefined && w < 0.5 ? 0 : 0.3 * Math.cos(Math.PI * w) ** 2
  return { ...foot, load, air: Math.sin(Math.PI * w) }
}

/** A foot that steps back: its toes leave last on the way there, so on the way back they come down first. */
function backed(leg: Leg, swing: Swing, t: number): FootNow {
  const [t0, t1, t2, t3] = swing.times
  const { from, to, lead } = swing
  const forth: Swing = { ...swing, back: false, from: to, to: from, times: [t0, t0 + t3 - t2, t0 + t3 - t1, t3] }
  delete forth.lead
  const foot = t <= t0 ? flatOn(from) : footAt(leg, [forth], to, t0 + t3 - t)
  if (lead === undefined || t >= (t1 + t2) / 2) return foot
  return { ...foot, load: 1 - smooth((t - lead) / (0.85 * (t1 - lead))) }
}

/** A foot in the middle of a step on the spot: off the floor before it goes sideways, over its place before it is down. */
function stepped(leg: Leg, { from, to, off, strike, lift }: Swing, w: number): Omit<FootNow, 'load' | 'air'> {
  const away = smooth((w - 0.12) / 0.8)
  const way = mix(pivoted(from, leg.toeFrom, off), pivoted(to, leg.heelFrom, -strike), away)
  const tip = lerp(off, -strike, smooth(w * 1.15))
  return {
    ankle: [way[0], way[1] + lift * Math.sin(Math.PI * w ** 0.7) ** 2, way[2]],
    yaw: lerp(from.yaw, near(from.yaw, to.yaw), away),
    on: slerp(from.on, to.on, away),
    pitch: tip,
    toes: tip > 0 ? tip * Math.sin(Math.PI * w) : tip,
  }
}

/** A foot that swings through: it leaves as fast as the push of the toes has it, and lands as the heel takes it up. */
function swung(leg: Leg, { times: [t0, t1, t2, t3], from, to, off, strike, lift, push, flown = 0 }: Swing, w: number) {
  const seconds = t2 - t1
  const leaving = Math.min(FASTEST * (1 + flown), (push * off) / (t1 - t0))
  const landing = Math.min(FASTEST, (2 * strike) / (t3 - t2))
  const a = rolling(from, leg.toeFrom, off, leaving)
  // The push takes the toes off the floor at once: they do not slide away on it.
  const kick = 3 * (1 + flown) * lift * seconds
  const b = rolling(to, leg.heelFrom, -strike, landing)
  // A runner's foot comes down while it still goes forward, else it would wait for the body far ahead on a straight leg.
  const still = 0.25 * flown
  const along = (axis: 0 | 1 | 2) =>
    eased(
      a.at[axis],
      b.at[axis],
      a.speed[axis] * seconds,
      b.speed[axis] * seconds + still * (b.at[axis] - a.at[axis]),
      w,
    )
  const away = smooth(w)
  const on = slerp(from.on, to.on, away)
  const tip = eased(off, -strike, Math.min(leaving * seconds, 0.9 * off), 0, Math.min(1, w * 1.1))
  const lifted = lift * Math.sin(Math.PI * w ** lerp(0.8, 0.9, flown)) ** 2
  const ankle: Vec3 = [along(0), along(1) + lifted + eased(0, 0, kick, 0, w), along(2)]
  // The joint of the toes is this high over the line from one print to the next.
  const ball = sub(turned(times(on, pitch(tip)), leg.toeFrom), turned(on, leg.toeFrom))
  const way = unit(sub(to.ankle, from.ankle))
  const up = turned(on, [0, 1, 0])
  const over = unit(sub(up, scaled(way, dot(up, way))))
  const high = dot(add(sub(ankle, from.ankle), ball), over)
  return { ankle, yaw: lerp(from.yaw, near(from.yaw, to.yaw), away), on, pitch: tip, toes: toesAt(leg, high, tip) }
}
