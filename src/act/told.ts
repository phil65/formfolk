import type { Pose, Vec3 } from '../figure/types.js'
import type { Walk } from '../person/types.js'
import { type Feeling, FEELING_FACES, FEELINGS, type FeelingShape } from './feelings.js'
import type { MannerShape } from './gaits.js'
import type { Made } from './gestures.js'
import type { Hold } from './holding.js'
import type { Legs } from './legs.js'
import { forward, lerp, RAD, smooth, span } from './math.js'
import type { Rig, Side } from './rig.js'
import type { Speech } from './say.js'
import type { Direction, Where } from './types.js'

interface Timed {
  at: number
  until: number
}

export interface Look extends Timed {
  where: Where | Direction | null
}

/** Everything an actor was told, apart from where to go: the second pass reads it. */
export interface Told {
  rig: Rig
  legs: Legs
  manner: MannerShape
  mannerName: Walk
  seed: string
  idle: boolean
  looks: Look[]
  /** The seconds at which what they look at changes, in order. */
  lookTimes: number[]
  feelings: (Timed & { name: Feeling; value: number; rise: number; fall: number })[]
  faces: (Timed & { shape: number; amount: number; rise: number; fall: number })[]
  gestures: (Timed & { made: Made })[]
  /** `side` is asked when the pose is: which hand is nearer depends on every order, also those told later. */
  points: (Timed & { where: Where; side: () => Side })[]
  reaches: (Timed & { where: Where; side: () => Side })[]
  poses: (Timed & { pose: Pose; blend: number })[]
  speeches: Speech[]
  /** What they take, hold and put down. */
  holds: Hold[]
}

/** What `checkMotion` reads of it: of the legs only where the feet are planned, and the ground. `tell` asks when the legs are free. */
export type Heard = Omit<Told, 'legs'> & { legs: Pick<Legs, 'foot' | 'ground' | 'free'> }

/** What each actor was told, for `checkMotion`: an `Actor` itself does not show it to who writes a film. */
const TOLD = new WeakMap<object, Told>()
export const keepTold = (actor: object, told: Told): void => void TOLD.set(actor, told)
export const toldOf = (actor: object): Heard | undefined => TOLD.get(actor)

/** How much of something shows that comes within `rise` seconds and goes within `fall`. */
export const shown = (t: number, { at, until }: Timed, rise: number, fall: number): number =>
  until <= at || t < at || t > until + fall
    ? 0
    : Math.min(smooth(span(t, at, at + rise)), 1 - smooth(span(t, until, until + fall)))

/** What they look at from a second on: the last look told that holds then. */
export function lookFrom(looks: readonly Look[], second: number): Look | undefined {
  for (let i = looks.length - 1; i >= 0; i--) {
    const look = looks[i]!
    if (look.at <= second && second < look.until) return look.where === null ? undefined : look
  }
  return undefined
}

/** Where a look goes at a second, seen from `from`. */
export function lookedAt(look: Look, t: number, from: Vec3): Vec3 {
  const { where } = look
  if (typeof where === 'function') return where(t)
  if (Array.isArray(where)) return where as Vec3
  const { facing, up = 0 } = where as Direction
  const [x, , z] = forward(facing)
  const flat = Math.cos(up * RAD) * 50
  return [from[0] + x * flat, from[1] + Math.sin(up * RAD) * 50, from[2] + z * flat]
}

/**
 * Two angles that follow what is looked at, each change taking `seconds`: eyes are fast, the head slower, the chest
 * slowest. `goal` says where the angles want to be for a look, as things are at the second asked.
 */
export function following(
  told: Told,
  t: number,
  seconds: number,
  goal: (look: Look | undefined) => readonly [number, number],
): [number, number] {
  const times = told.lookTimes
  let last = times.length - 1
  while (last >= 0 && times[last]! > t) last--
  let done = last
  while (done >= 0 && t - times[done]! < seconds) done--
  let [a, b] = goal(done >= 0 ? lookFrom(told.looks, times[done]!) : undefined)
  for (let i = done + 1; i <= last; i++) {
    const [ga, gb] = goal(lookFrom(told.looks, times[i]!))
    const e = smooth((t - times[i]!) / seconds)
    a = lerp(a, ga, e)
    b = lerp(b, gb, e)
  }
  return [a, b]
}

/** What the feelings of a second do: to the shapes of the face, and to how the body is held. */
export function feltAt(told: Told, t: number, shapes: Float32Array): Required<Omit<FeelingShape, 'face'>> {
  const held = { back: 0, head: 0, tilt: 0, shoulders: 0 }
  for (const feeling of told.feelings) {
    const amount = feeling.value * shown(t, feeling, feeling.rise, feeling.fall)
    if (amount === 0) continue
    for (const [shape, full] of FEELING_FACES[feeling.name]) shapes[shape]! += amount * full
    const body: FeelingShape = FEELINGS[feeling.name]
    held.back += amount * (body.back ?? 0)
    held.head += amount * (body.head ?? 0)
    held.tilt += amount * (body.tilt ?? 0)
    held.shoulders += amount * (body.shoulders ?? 0)
  }
  return held
}
