import type { Vec3 } from '../figure/types.js'
import { type Gait, GAITS, type MannerShape } from './gaits.js'
import { forward, headingOf, near, smooth, span } from './math.js'
import type { Rig, Side } from './rig.js'
import {
  footAt,
  type FootNow,
  type Ground,
  type Move,
  type PlaceIn,
  placeIn,
  planTurn,
  planWay,
  type Print,
  standing,
  standWidth,
  type Swing,
} from './steps.js'
import type { Place } from './way.js'

/** One time of sitting: the seconds they begin to sit down, sit, begin to get up and stand again. */
export interface Sitting {
  from: number
  seated: number
  up: number
  end: number
  /** Where the hips are when they sit, the seat's height, and where they face. */
  x: number
  z: number
  height: number
  heading: number
}

/** Where somebody is at a second, and what their legs are doing. */
export interface PlaceNow extends PlaceIn {
  move?: Move
}

/**
 * Seconds of sitting down and of getting up, and what happens at which share of them: the hips move from one share to the
 * other, the back is bowed most at `bowed`. The back has all of the time, so it never swings up at once.
 */
const DOWN = { seconds: 1.65, hips: [0, 0.7], bowed: 0.56 } as const
const UP = { seconds: 1.5, hips: [0.27, 0.95], bowed: 0.42 } as const
const bowAt = (u: number, most: number): number => (u < most ? smooth(u / most) : smooth((1 - u) / (1 - most)))
/** Throws when a turn can not take that long. */
export function checkSeconds(seconds?: number): void {
  if (seconds !== undefined && !(seconds >= 0.05 && Number.isFinite(seconds))) {
    throw new Error(`A turn can not take ${seconds} seconds: write at least 0.05, or leave seconds out`)
  }
}
const said = (n: number) => String(Math.round(n * 100) / 100)

/**
 * The first pass (design §9): ways, turns and seats, and from them where somebody is at any second. It knows nothing of
 * arms, heads or faces, so another actor may ask it.
 */
export class Legs {
  readonly moves: Move[] = []
  readonly swings: Record<Side, Swing[]> = { left: [], right: [] }
  readonly sittings: Sitting[] = []
  readonly #first: Record<Side, Print>
  readonly #start: Place
  #prints: Record<Side, Print>
  #place: Place
  /** The second from which the legs have nothing to do. */
  free = 0

  constructor(
    readonly rig: Rig,
    readonly manner: MannerShape,
    readonly ground: Ground,
    start: Place,
    readonly name: string,
  ) {
    this.#start = start
    this.#place = start
    this.#first = standing(rig, start, ground, standWidth(rig))
    this.#prints = this.#first
  }

  /** Where they are when everything they were told is done. */
  get last(): Place {
    return this.#place
  }

  #seated(at: number, what: string): void {
    const sitting = this.sittings.at(-1)
    if (sitting && sitting.up === Infinity) {
      throw new Error(
        `${this.name} sits from ${said(sitting.seated)} s on and can not ${what}: write stand({ at: ${said(Math.max(at, sitting.seated))} }) before, and ${what} when that is done`,
      )
    }
  }

  #add(planned: { move: Move; swings: Record<Side, Swing[]>; prints: Record<Side, Print> }): number {
    this.moves.push(planned.move)
    this.swings.left.push(...planned.swings.left)
    this.swings.right.push(...planned.swings.right)
    this.#prints = planned.prints
    this.#place = planned.move.end
    this.free = planned.move.to
    return this.free
  }

  turn(at: number, heading: number, seconds?: number): number {
    this.#seated(at, 'turn')
    const from = Math.max(at, this.free)
    const to = near(this.#place.heading, heading)
    if (Math.abs(to - this.#place.heading) < 0.5) return from
    return this.#add(planTurn(this.rig, this.#place, this.#prints, { from, heading: to, seconds, ground: this.ground }))
  }

  /** `seconds`: from setting off until they stand there, a turn towards the way included. */
  go(
    at: number,
    through: readonly (readonly [number, number])[],
    gait: Gait,
    speed?: number,
    seconds?: number,
  ): number {
    this.#seated(at, 'go')
    if (!(gait in GAITS)) throw new Error(`There is no gait "${gait}". There are: ${Object.keys(GAITS).join(', ')}`)
    if (speed !== undefined && !(speed >= 0.05 && Number.isFinite(speed))) {
      throw new Error(
        `Nobody goes at a speed of ${speed}: write metres a second, at least 0.05 (a walk is about 1.2, a run 2.7), or leave speed out for the gait's own`,
      )
    }
    if (seconds !== undefined && speed !== undefined) {
      throw new Error(
        `A way takes its seconds (${seconds}) or goes at a speed (${speed}), not both: leave one of them out`,
      )
    }
    if (seconds !== undefined && !(seconds >= 0.05 && Number.isFinite(seconds))) {
      throw new Error(
        `A way can not take ${seconds} seconds: write how long it takes from setting off until they are there, or leave seconds out for the gait's own speed`,
      )
    }
    const from = Math.max(at, this.free)
    const here = this.#place
    const first = through.find(([x, z]) => Math.hypot(x - here.x, z - here.z) > 0.02)
    // There already: with seconds they stand until those are over, so what comes next keeps its time.
    if (!first) return from + (seconds ?? 0)
    // A way that starts beside or behind them: they turn first.
    const toward = near(here.heading, headingOf(first[0] - here.x, first[1] - here.z))
    const turn =
      Math.abs(toward - here.heading) > 60
        ? planTurn(this.rig, here, this.#prints, { from, heading: toward, ground: this.ground })
        : undefined
    const stays: Side | undefined = turn && (toward > here.heading ? 'right' : 'left')
    const turned = turn ? turn.move.to - from : 0
    // Planned before the turn is kept: a way that can not be gone leaves them as they were.
    const way = planWay(this.rig, turn?.move.end ?? here, turn?.prints ?? this.#prints, {
      ...{ from: from + turned, through, gait, speed, stays, ground: this.ground },
      ...(seconds !== undefined && { seconds: seconds - turned, turned }),
      shape: GAITS[gait],
      manner: this.manner,
    })
    if (turn) this.#add(turn)
    return this.#add(way)
  }

  /** Sits down on a seat right behind them, or on one they stand in front of. Answers the second they sit. */
  sit(at: number, height: number, on?: { x: number; y: number; z: number; heading: number }): number {
    this.#seated(at, 'sit down again')
    const from = Math.max(at, this.free)
    const here = this.#place
    // The feet stay; the hips go back by most of a thigh.
    const back = 0.88 * this.rig.legs.left.thigh
    let seat: { x: number; z: number; heading: number } | undefined = on
    if (seat) {
      const [fx, , fz] = forward(seat.heading)
      const spot: Vec3 = [seat.x + fx * back, 0, seat.z + fz * back]
      const off = Math.hypot(here.x - spot[0], here.z - spot[2])
      const askew = Math.abs(near(seat.heading, here.heading) - seat.heading)
      if (off > 0.25 || askew > 35) {
        throw new Error(
          `${this.name} is ${said(off)} m from where one sits down on this seat${askew > 35 ? ` and faces ${said(askew)}° away from it` : ''}: write go({ at, to: [${said(spot[0])}, 0, ${said(spot[2])}], facing: ${said(seat.heading)} }) before, and sit when that is done`,
        )
      }
    } else {
      const [fx, , fz] = forward(here.heading)
      seat = { x: here.x - fx * back, z: here.z - fz * back, heading: here.heading }
    }
    const seated = from + DOWN.seconds
    // Kept as a height in the world: a seat says its own, one without a place stands `height` over the ground there.
    const top = on ? on.y : this.ground(seat.x, seat.z) + height
    this.sittings.push({ from, seated, up: Infinity, end: Infinity, ...seat, height: top })
    this.free = seated
    return seated
  }

  /** Gets up. Answers the second they stand. */
  stand(at: number): number {
    const sitting = this.sittings.at(-1)
    if (!sitting || sitting.up !== Infinity) return Math.max(at, this.free)
    sitting.up = Math.max(at, sitting.seated)
    sitting.end = sitting.up + UP.seconds
    this.free = sitting.end
    return sitting.end
  }

  at(t: number): PlaceNow {
    for (let i = this.moves.length - 1; i >= 0; i--) {
      const move = this.moves[i]!
      if (move.from > t) continue
      if (t >= move.to) return { ...move.end, speed: 0, push: 0, rise: 0, done: 0 }
      return { ...placeIn(move, t), move }
    }
    return { ...this.#start, speed: 0, push: 0, rise: 0, done: 0 }
  }

  foot(side: Side, t: number): FootNow {
    return footAt(this.rig.legs[side], this.swings[side], this.#first[side], t)
  }

  /**
   * How far they sit at a second (0 to 1), how far they bow on the way down or up (0 to 1), and on what. The back
   * bows before the hips leave the seat, and comes up after they are on it: else they would fall over backwards.
   */
  sitting(t: number): { weight: number; bow: number; on?: Sitting } {
    for (let i = this.sittings.length - 1; i >= 0; i--) {
      const on = this.sittings[i]!
      if (on.from > t) continue
      if (t >= on.end) break
      if (t < on.seated) {
        const u = (t - on.from) / (on.seated - on.from)
        return { weight: smooth(span(u, ...DOWN.hips)), bow: bowAt(u, DOWN.bowed), on }
      }
      if (t < on.up) return { weight: 1, bow: 0, on }
      const u = (t - on.up) / (on.end - on.up)
      return { weight: 1 - smooth(span(u, ...UP.hips)), bow: bowAt(u, UP.bowed), on }
    }
    return { weight: 0, bow: 0 }
  }
}
