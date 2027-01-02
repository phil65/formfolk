import { type PoseName, POSES } from '../figure/pose.js'
import type { Figure, Pose, Vec3 } from '../figure/types.js'
import { type ShapeName, SHAPES } from '../model/names.js'
import { needHeading, needNumber, needPlace, needSpan, needWhere, optNumber } from './asked.js'
import { headBy } from './body.js'
import { type Feeling, FEELING_NAMES } from './feelings.js'
import { type Gait, MANNERS } from './gaits.js'
import { type Gesture, type GestureName, GESTURE_NAMES, GESTURES, type Made, makeGesture } from './gestures.js'
import { checkSeconds, Legs } from './legs.js'
import { finite, headingOf, leftward, near } from './math.js'
import { rigOf, seatHeight, type Side } from './rig.js'
import { speechOf } from './say.js'
import { poseBy, putBy, takeBy, type TakeOptions, thingBy, type ThingNow, thingsOf } from './things.js'
import { whileTold } from './swing.js'
import { keepTaken } from './taken.js'
import { keepTold, type Told } from './told.js'
import type { ActorOptions, Direction, Seat, Span, Where } from './types.js'

export interface GoOptions {
  at: number
  /** A place on the ground, or where something is at the second they set off. */
  to: Where
  /** More places on the way there. */
  via?: readonly Vec3[]
  /** Metres they stop before `to`. */
  gap?: number
  gait?: Gait
  /** Metres a second; the gait's own without. Back and aside nobody gets faster than about 1.1 and 0.5. */
  speed?: number
  /**
   * Seconds from setting off until they stand there, in place of a speed: a turn towards the way is part of them, one to
   * `facing` comes after. An error when the gait can not be that fast or that slow; who is there already stands so long.
   */
  seconds?: number
  /**
   * Whether they turn to go to a place behind or beside them. Without: they step back or aside to one up to half a metre
   * away and turn towards one farther off. `false`: never, however far; they still face there what they faced before.
   */
  turn?: boolean
  /** What they face when they are there: degrees, or a place. */
  facing?: number | Where
}

/** Somebody who is told what to do, in seconds: `anna.go({ at: 2, to: [0, 0, 3] }); anna.look(lamp, { at: 4 })`. */
export interface Actor {
  readonly figure: Figure
  /** Goes somewhere. Answers the second they are there. */
  go(o: GoOptions): number
  /** Turns on the spot, in steps, to degrees or to a place. Answers the second it is done. */
  turn(o: { at: number; to: number | Where; seconds?: number }): number
  /** Eyes first, then the head, then the chest if it is far to the side. `null` lets go. */
  look(where: Where | Direction | null, o: Span): this
  /**
   * Sits down: on a seat of `height` right behind them, or `on` a seat they stand in front of. With `until` they get
   * up then. On a seat too high for their legs these hang from it. Answers the second they sit.
   */
  sit(o: Span & { height?: number; on?: Seat }): number
  /** Gets up from sitting. Answers the second they stand. */
  stand(o: { at: number }): number
  /** A feeling by its name (`FEELINGS`), 0 to 1; several add up. */
  feel(name: Feeling, value: number, o: Span & { rise?: number; fall?: number }): this
  /** Every feeling told so far ends at this second. */
  calm(o: { at: number }): this
  /** One shape of the face by hand, over what feelings, speech and blinking do with it. */
  face(shape: ShapeName, amount: number, o: Span & { rise?: number; fall?: number }): this
  /**
   * A gesture by its name (`GESTURES`), or one of one's own as data: `{ seconds, keys }`. `hand: 'left'` mirrors it to
   * the other side. Answers the second it is over.
   */
  gesture(gesture: GestureName | Gesture | Made, o: Span & { hand?: Side }): number
  /** Points at a place with a straight arm, the one on its side; without `until`, for two seconds. */
  point(where: Where, o: Span & { hand?: Side }): this
  /** Puts a hand somewhere, as far as the arm reaches. */
  reach(where: Where, o: Span & { hand?: Side }): this
  /**
   * Takes a thing of the host's by its name: the hand goes to where it stands and closes round it, the arm carries it.
   * Answers the second it is in the hand. Without `from` it is in the hand from `at` on: `take('bag', { at: 0 })`.
   */
  take(thing: string, o: TakeOptions): number
  /** Puts down at a place what they have in a hand. Answers the second it stands there. */
  put(thing: string, o: { at: number; to: Vec3 }): number
  /** A pose by its name (`POSES`), blended in and out over `blend` seconds. `null`: the poses told so far end. */
  pose(name: PoseName | null, o: Span & { blend?: number }): this
  /** Moves the mouth for a text, a syllable at a time; no sound. Answers the second it is said. */
  say(text: string, o: { at: number; speed?: number }): number
  /** Where they stand and where they face, in degrees, by ways, turns and seats alone. */
  placeAt(t: number): { at: Vec3; facing: number }
  /** Where their head is, by ways and seats alone: safe to ask from another actor's `look`. */
  headAt(t: number): Vec3
  /**
   * Where a thing is at a second, in any order: where it stood, in the hand, where it was put. Nothing before the second
   * from which it is in a hand without having stood anywhere. A look may follow it: `(t) => anna.thingAt('cup', t)!.at`.
   */
  thingAt(thing: string, t: number): ThingNow | undefined
  /** The names of all the things they were told to take. */
  readonly things: readonly string[]
  /** The whole body at any second, in any order: the same orders give the same pose at the same second. */
  poseAt(t: number): Pose
  /** When the last thing they were told is over. */
  readonly busyUntil: number
}

const known = (what: string, name: string, names: readonly string[]): void => {
  if (!names.includes(name)) throw new Error(`There is no ${what} "${name}". There are: ${names.join(', ')}`)
}
const ground2 = (p: Vec3): [number, number] => [p[0], p[2]]

/** What only asks an actor; everything else it can do is an order. */
const QUESTIONS = ['placeAt', 'headAt', 'thingAt', 'poseAt']

/** Every order, also one that throws, is known as one while it is given: what is kept of how things swing depends on it. */
function heeding(actor: Actor): Actor {
  for (const [name, tell] of Object.entries(actor)) {
    if (typeof tell !== 'function' || QUESTIONS.includes(name)) continue
    const heard = (...given: unknown[]): unknown => whileTold(() => tell(...given))
    Object.assign(actor, { [name]: heard })
  }
  return actor
}

export function createActor(figure: Figure, options: ActorOptions = {}): Actor {
  const rig = rigOf(figure)
  const name = figure.name ?? 'The person'
  const mannerName = options.manner ?? figure.manner
  known('manner', mannerName, Object.keys(MANNERS))
  const manner = MANNERS[mannerName]
  const start = { x: options.at?.[0] ?? 0, z: options.at?.[2] ?? 0, heading: options.facing ?? 0 }
  const legs = new Legs(rig, manner, options.ground ?? (() => 0), start, name)
  const told: Told = {
    ...{ rig, legs, manner, mannerName, seed: String(options.seed ?? figure.name ?? 'somebody') },
    idle: options.idle ?? true,
    ...{
      looks: [],
      lookTimes: [],
      feelings: [],
      faces: [],
      gestures: [],
      points: [],
      reaches: [],
      poses: [],
      speeches: [],
      holds: [],
    },
  }
  const made = new Map<string, Made>()
  let busy = 0
  const until = (second: number): number => {
    if (Number.isFinite(second)) busy = Math.max(busy, second)
    return second
  }
  const placed = (where: Where, t: number): Vec3 => (typeof where === 'function' ? where(t) : where)
  const span = ({ at, until: end = Infinity }: Span) => ({ at, until: end })
  /** The heading of degrees, or towards something from a place on the ground; none towards that place itself. */
  const headingTo = (to: number | Where | undefined, [x, z]: readonly [number, number], t: number) => {
    if (to === undefined || typeof to === 'number') return to
    const [tx, , tz] = placed(to, t)
    return Math.hypot(tx - x, tz - z) < 1e-6 ? undefined : headingOf(tx - x, tz - z)
  }
  /** The hand on the side something is on; the right one for what is straight ahead. */
  const nearer = (where: Where, t: number): Side => {
    const here = legs.at(t)
    const [x, , z] = placed(where, t)
    const [lx, , lz] = leftward(here.heading)
    return (x - here.x) * lx + (z - here.z) * lz > 0.05 ? 'left' : 'right'
  }

  const actor: Actor = {
    figure,
    get busyUntil() {
      return busy
    },
    go({ at, to, via = [], gap = 0, gait = 'walk', speed, seconds, turn, facing }) {
      needNumber('go', 'at', at)
      needWhere('go', 'to', to)
      for (const one of via) needPlace('go', 'via', one)
      if (facing !== undefined) needHeading('go', 'facing', facing)
      if (!finite(gap) || gap < 0) {
        throw new Error(`gap can not be ${gap}: write metres from 0 up (how far before to they stop), or leave gap out`)
      }
      const here = legs.last
      const from = Math.max(at, legs.free)
      const goal = placed(to, from)
      const before = via.at(-1) ?? ([here.x, 0, here.z] as const)
      const way = Math.hypot(goal[0] - before[0], goal[2] - before[2])
      const short = way > 0 ? Math.min(gap, way) / way : 0
      const end: [number, number] = [goal[0] + (before[0] - goal[0]) * short, goal[2] + (before[2] - goal[2]) * short]
      const last = headingTo(facing, end, from)
      const there = legs.go(at, [...via.map(ground2), end], { gait, speed, seconds, turn, facing: last })
      return until(facing === undefined ? there : actor.turn({ at: there, to: facing }))
    },
    turn({ at, to, seconds }) {
      needNumber('turn', 'at', at)
      needHeading('turn', 'to', to)
      checkSeconds(seconds)
      const here = legs.last
      const from = Math.max(at, legs.free)
      const heading = headingTo(to, [here.x, here.z], from)
      if (heading === undefined) return until(from)
      return until(legs.turn(at, near(here.heading, heading), seconds))
    },
    look(where, o) {
      needSpan('look', o)
      if (where !== null && typeof where === 'object' && 'facing' in where) {
        needNumber('look', 'facing', where.facing)
        optNumber('look', 'up', where.up)
      } else if (where !== null) needWhere('look', 'a direction or', where)
      told.looks.push({ where, ...span(o) })
      const times = new Set<number>()
      for (const look of told.looks) {
        times.add(look.at)
        if (Number.isFinite(look.until)) times.add(look.until)
      }
      told.lookTimes = [...times].sort((a, b) => a - b)
      return actor
    },
    sit({ at, until: up, height, on }) {
      needSpan('sit', { at, until: up })
      optNumber('sit', 'height', height)
      if (on) {
        needPlace('sit', 'on.at', on.at)
        needNumber('sit', 'on.facing', on.facing)
      }
      const seat = on && { x: on.at[0], y: on.at[1], z: on.at[2], heading: on.facing }
      const seated = legs.sit(at, height ?? seatHeight(rig), seat)
      if (up !== undefined) return (until(legs.stand(Math.max(up, seated))), seated)
      return until(seated)
    },
    stand({ at }) {
      needNumber('stand', 'at', at)
      return until(legs.stand(at))
    },
    feel(feeling, value, o) {
      known('feeling', feeling, FEELING_NAMES)
      needSpan('feel', o)
      needNumber('feel', 'value', value)
      optNumber('feel', 'rise', o.rise)
      optNumber('feel', 'fall', o.fall)
      const rise = o.rise ?? 0.4
      told.feelings.push({ name: feeling, value, rise, fall: o.fall ?? rise * 1.6, ...span(o) })
      return actor
    },
    calm({ at }) {
      needNumber('calm', 'at', at)
      for (const feeling of told.feelings) feeling.until = Math.max(feeling.at, Math.min(feeling.until, at))
      return actor
    },
    face(shape, amount, o) {
      known('shape of the face', shape, SHAPES)
      needSpan('face', o)
      needNumber('face', 'amount', amount)
      optNumber('face', 'rise', o.rise)
      optNumber('face', 'fall', o.fall)
      const rise = o.rise ?? 0.2
      told.faces.push({ shape: SHAPES.indexOf(shape), amount, rise, fall: o.fall ?? rise, ...span(o) })
      return actor
    },
    gesture(which, o) {
      needSpan('gesture', o)
      let gesture: Made
      if (typeof which === 'string') {
        known('gesture', which, GESTURE_NAMES)
        const key = `${which}:${o.hand ?? 'right'}`
        if (!made.has(key)) made.set(key, makeGesture(rig, GESTURES[which], o.hand === 'left'))
        gesture = made.get(key)!
      } else {
        // What `makeGesture` gave has no keys any more; all else is data and is checked.
        gesture = 'keys' in which ? makeGesture(rig, which, o.hand === 'left') : which
      }
      const end = o.until ?? o.at + gesture.seconds
      told.gestures.push({ made: gesture, at: o.at, until: end })
      return until(end)
    },
    point(where, o) {
      const { hand, at } = o
      needSpan('point', o)
      needWhere('point', 'to', where)
      const side = () => hand ?? nearer(where, at)
      told.points.push({ where, side, at, until: until(o.until ?? at + 2) })
      return actor
    },
    reach(where, o) {
      const { hand, at } = o
      needSpan('reach', o)
      needWhere('reach', 'to', where)
      told.reaches.push({ where, side: () => hand ?? nearer(where, at), ...span(o) })
      return actor
    },
    take(thing, o) {
      const taken = takeBy(told, thing, o, nearer)
      keepTaken(actor, thing, taken)
      return until(taken)
    },
    put: (thing, o) => until(putBy(told, thing, o)),
    pose(which, o) {
      needSpan('pose', o)
      optNumber('pose', 'blend', o.blend)
      if (which === null) {
        for (const pose of told.poses) pose.until = Math.max(pose.at, Math.min(pose.until, o.at))
        return actor
      }
      known('pose', which, Object.keys(POSES))
      told.poses.push({ pose: POSES[which](figure), blend: o.blend ?? 0.4, ...span(o) })
      return actor
    },
    say(text, { at, speed }) {
      needNumber('say', 'at', at)
      const speech = speechOf(text, at, speed)
      told.speeches.push(speech)
      return until(speech.to)
    },
    placeAt(t) {
      const { x, z, heading } = legs.at(t)
      return { at: [x, legs.ground(x, z), z], facing: heading }
    },
    headAt: (t) => headBy(told, t),
    thingAt: (thing, t) => thingBy(told, thing, t),
    get things() {
      return thingsOf(told)
    },
    poseAt: (t) => poseBy(told, t),
  }
  keepTold(actor, told)
  return heeding(actor)
}
