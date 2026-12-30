import { length, sub } from '../figure/math.js'
import type { Pose, Quat, Vec3 } from '../figure/types.js'
import { poseOf } from './body.js'
import { type Carry, graspOf } from './grasp.js'
import { comingTo } from './coming.js'
import { type Coming, gripIn, type Hold, putAt, PUTTING, type Spot, type Swung, TAKING, thingIn } from './holding.js'
import { forward, headingOf, yaw } from './math.js'
import type { Side } from './rig.js'
import { freely, hangsBy, looksAt, swungBy, whileAsked } from './swing.js'
import type { Told } from './told.js'
import type { Where } from './types.js'

export interface TakeOptions {
  /** The second the hand sets off for it; without `from`, the second from which it is in the hand. */
  at: number
  /**
   * Where the thing stands: its zero point. Without: where they put it before, and if they never had it, it is in the
   * hand from `at` on.
   */
  from?: Vec3
  /** How it is turned there about its upright axis, in degrees; default 0. */
  facing?: number
  /** The point of the thing that the fingers close round, in the thing's own axes: a handle. Default its zero point. */
  by?: Vec3
  /** `upright` before them (default), or `hanging` at the end of the arm, like a bag: there it swings as the hand moves. */
  carry?: Carry
  /** How thick it is where the fingers close round it, in metres; default 0.03, at most 0.09. */
  thick?: number
  /** Without: the free hand on its side, the right one for what is straight ahead. */
  hand?: Side
}

/** Where a thing is at a second. */
export interface ThingNow {
  /** Its zero point. */
  at: Vec3
  turn: Quat
  /** The hand that has it; none while it stands somewhere. */
  hand?: Side
  /** The second since which it stands there or is in that hand; -Infinity where it stood before anybody took it. */
  since: number
}

const n = (x: number) => String(Math.round(x * 100) / 100)
const place = (p: readonly number[]) => `[${p.map(n).join(', ')}]`
const other = (side: Side): Side => (side === 'left' ? 'right' : 'left')
const endOf = (hold: Hold) => hold.put?.down ?? Infinity
const isPlace = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)

/** How many poses are being made right now, of anybody: a look may ask for a thing while one is. */
let making = 0
/** Somebody with all their orders but those that ask a function where something is. */
const alone = (told: Told): Told => ({
  ...told,
  looks: told.looks.map((look) => (typeof look.where === 'function' ? { ...look, where: null } : look)),
  points: told.points.filter(({ where }) => typeof where !== 'function'),
  reaches: told.reaches.filter(({ where }) => typeof where !== 'function'),
})

/**
 * The pose at a second. Whoever is asked for one while another is being made (a look at a thing in their hand) answers
 * as if they looked at nothing that moves: so they ask nobody themselves, and no two people wait for each other.
 */
export function poseBy(told: Told, t: number): Pose {
  making++
  try {
    return whileAsked(() => poseOf(making > 1 ? alone(told) : told, t))
  } finally {
    making--
  }
}

export const thingsOf = (told: Told): string[] => [...new Set(told.holds.map(({ thing }) => thing))]

/** The hold of a thing that counts at a second: the last one that has begun, else the first there is. */
function holdOf(told: Told, thing: string, t: number): Hold | undefined {
  const holds = told.holds.filter((hold) => hold.thing === thing)
  return holds.findLast(({ taken }) => taken <= t) ?? holds[0]
}

export function thingBy(told: Told, thing: string, t: number): ThingNow | undefined {
  const hold = holdOf(told, thing, t)
  if (!hold) {
    const all = thingsOf(told).join(', ')
    throw new Error(
      `${told.legs.name} was never told to take "${thing}"${all ? `; the things there are: ${all}` : ''}. Tell them first: take("${thing}", { at, from: [x, y, z] })`,
    )
  }
  const standing = ({ at, facing }: Spot, since: number): ThingNow => ({ at, turn: yaw(facing), since })
  if (t >= endOf(hold)) return standing(putAt(told, hold), endOf(hold))
  if (t < hold.taken) return hold.from && standing(hold.from, -Infinity)
  return whileAsked(() => {
    const pose = poseBy(told, t)
    return { ...thingIn(told, hold, t, pose, swungAt(told, hold, t, pose)), hand: hold.side, since: hold.taken }
  })
}

/** How a thing that hangs from a hand swings at a second; nothing for one that is carried upright. */
function swungAt(told: Told, hold: Hold, t: number, pose: Pose): Swung | undefined {
  if (hold.carry !== 'hanging') return undefined
  const long = hangsBy(hold.by)
  const hand = looksAt(hold, making ? 'alone' : 'whole', (then) => gripIn(told, hold, then, poseBy(told, then)))
  return { by: swungBy(long, hold.taken, t, gripIn(told, hold, t, pose), hand), long, share: freely(hold, t) }
}

function checkSecond(order: 'take' | 'put', thing: string, at: number): void {
  if (Number.isFinite(at)) return
  const like = order === 'take' ? '{ at: 3, from: [x, y, z] }' : '{ at: 8, to: [x, y, z] }'
  throw new Error(
    `${order} "${thing}" needs at as a number, not ${String(at)}: the second the hand sets off, like ${order}("${thing}", ${like})`,
  )
}

function checkTake(thing: string, { from, by, thick, carry, facing, hand }: TakeOptions): void {
  const given = { from, by }
  for (const field of ['from', 'by'] as const) {
    if (given[field] === undefined || isPlace(given[field])) continue
    const what =
      field === 'from' ? 'where the thing stands' : "the point of the thing they hold it by, in the thing's axes"
    throw new Error(`take "${thing}" needs ${field} as three numbers in metres, [x, y, z] with y up: ${what}`)
  }
  if (thick !== undefined && !(thick >= 0.005 && thick <= 0.09)) {
    throw new Error(
      `A hand does not close round ${thick} m: write thick from 0.005 to 0.09, how thick "${thing}" is where they hold it, and by for the place of its handle`,
    )
  }
  if (carry !== undefined && carry !== 'upright' && carry !== 'hanging') {
    throw new Error(`There is no carry "${String(carry)}". There are: upright (before them), hanging (like a bag)`)
  }
  if (facing !== undefined && !Number.isFinite(facing)) {
    throw new Error(`facing says how "${thing}" is turned where it stands, in degrees: a number, or leave it out`)
  }
  if (hand !== undefined && hand !== 'left' && hand !== 'right') {
    throw new Error(`There is no hand "${String(hand)}": write left or right, or leave hand out`)
  }
}

/** The hand that takes a thing: the one asked for, or a free one, that on its side first. */
function handFor(told: Told, thing: string, start: number, asked: Side | undefined, nearer: () => Side): Side {
  const who = told.legs.name
  const fullOf = (side: Side) => told.holds.find((hold) => hold.side === side && endOf(hold) > start)
  const has = told.holds.find((hold) => hold.thing === thing && endOf(hold) > start)
  if (has) {
    throw new Error(
      `${who} has "${thing}" already, in the ${has.side} hand from ${n(has.taken)} s on: write put("${thing}", { at, to: [x, y, z] }) before, or leave this take out`,
    )
  }
  const first = asked ?? nearer()
  const full = fullOf(first)
  if (!full) return first
  if (!asked && !fullOf(other(first))) return other(first)
  const free = fullOf(other(first)) ? '' : `, or hand: "${other(first)}"`
  const both = asked ? `The ${first} hand of ${who} is` : `Both hands of ${who} are`
  throw new Error(
    `${both} full at ${n(start)} s, with "${full.thing}"${asked ? '' : ` and "${fullOf(other(first))!.thing}"`}: write put("${full.thing}", { at, to: [x, y, z] }) before${free}`,
  )
}

/** Throws when a hand does not get to a thing or a place, with what to write instead. */
function checkReach(told: Told, hold: Hold, t: number, to: Vec3, order: 'take' | 'put'): void {
  const { rig, legs } = told
  const { x, z, heading } = legs.at(t)
  const missing = length(sub(thingIn(told, hold, t, poseBy(told, t)).at, to))
  const [dx, dz] = [to[0] - x, to[2] - z]
  const far = Math.hypot(dx, dz)
  const [fx, , fz] = forward(heading)
  const behind = dx * fx + dz * fz < -0.05
  if (missing <= 0.02 && !behind) return
  const who = legs.name
  const what = order === 'take' ? `"${hold.thing}"` : `The place for "${hold.thing}"`
  const near = 0.6 * (rig.arms[hold.side].upper + rig.arms[hold.side].fore) + 0.1 * rig.scale
  const then = `${order} it when that is done`
  if (behind && far <= near + 0.3) {
    throw new Error(`${what} is behind ${who} at ${n(t)} s: write turn({ at, to: ${place(to)} }) before, and ${then}`)
  }
  const reach = `${n(missing)} m farther than the ${hold.side} arm of ${who} reaches at ${n(t)} s`
  if (far <= near + 0.02) {
    throw new Error(
      `${what} is at a height of ${n(to[1])} m, ${reach}: ${order === 'take' ? 'let it stand' : 'write a place'} ${to[1] > legs.ground(x, z) + rig.rest[rig.arms[hold.side].arm]![1] ? 'lower' : 'higher'}`,
    )
  }
  const spot = [to[0] - (dx / far) * near, 0, to[2] - (dz / far) * near]
  throw new Error(
    `${what} at ${place(to)} is ${reach}, from ${place([x, 0, z])}: write go({ at, to: ${place(spot)}, facing: ${n(headingOf(dx, dz))} }) before, and ${then}`,
  )
}

/** Takes a thing. Answers the second it is in the hand. */
export function takeBy(told: Told, thing: string, o: TakeOptions, nearer: (where: Where, t: number) => Side): number {
  checkSecond('take', thing, o.at)
  checkTake(thing, o)
  const { at: start, by = [0, 0, 0], carry = 'upright', thick = 0.03 } = o
  const before = told.holds.findLast((hold) => hold.thing === thing && endOf(hold) <= start)
  const last = before && putAt(told, before)
  const at = o.from ?? last?.at
  const from = at && { at, facing: o.facing ?? (o.from ? 0 : last!.facing) }
  const taken = from ? start + TAKING.reach + TAKING.close : start
  const side = handFor(told, thing, start, o.hand, () => (from ? nearer(from.at, taken) : 'right'))
  const hold: Hold = { thing, side, carry, thick, grasp: graspOf(told.rig, side, thick, carry), by, start, taken }
  if (!from) return (told.holds.push(hold), taken)
  const takes = (coming: Coming): Hold => ({ ...hold, from: { ...from, ...coming } })
  const way = { start, reach: TAKING.reach, there: taken, leaves: taken }
  const now = takes(
    comingTo(told.rig, hold, way, (coming, t) => poseBy({ ...told, holds: [...told.holds, takes(coming)] }, t)),
  )
  tryOut(told, [...told.holds, now], (then) => checkReach(then, now, taken, from.at, 'take'))
  return taken
}

/** Puts a thing down. Answers the second it stands there. */
export function putBy(told: Told, thing: string, { at, to }: { at: number; to: Vec3 }): number {
  const who = told.legs.name
  checkSecond('put', thing, at)
  if (!isPlace(to)) {
    throw new Error(
      `put "${thing}" needs to: the place it shall stand at, as three numbers in metres, [x, y, z] with y up, like [0.2, 0.75, 0.4]`,
    )
  }
  const hold = told.holds.findLast((one) => one.thing === thing && one.start <= at)
  if (!hold || endOf(hold) <= at || hold.put) {
    const later = told.holds.find((one) => one.thing === thing && one.start > at)
    const why = hold?.put
      ? `puts it down at ${n(hold.put.down)} s`
      : later
        ? `takes it at ${n(later.taken)} s`
        : 'was never told to take it'
    const instead =
      later && !hold ? `write at: ${n(later.taken)} or later` : `write take("${thing}", { at, from: [x, y, z] }) before`
    throw new Error(`${who} does not have "${thing}" at ${n(at)} s, ${who} ${why}: ${instead}`)
  }
  const start = Math.max(at, hold.taken)
  const down = start + PUTTING.reach
  const puts = (coming: Coming): Hold => ({ ...hold, put: { to, start, down, ...coming } })
  const holds = (now: Hold): Hold[] => told.holds.map((one) => (one === hold ? now : one))
  const last = down - 1e-6
  const way = { start, reach: PUTTING.reach, there: last, leaves: down + PUTTING.open }
  const now = puts(comingTo(told.rig, hold, way, (coming, t) => poseBy({ ...told, holds: holds(puts(coming)) }, t)))
  tryOut(told, holds(now), (then) => checkReach(then, now, last, to, 'put'))
  return down
}

/** Keeps the holds if they pass the check: an order that throws leaves them as they were. */
function tryOut(told: Told, holds: Hold[], check: (told: Told) => void): void {
  check({ ...told, holds })
  told.holds = holds
}
