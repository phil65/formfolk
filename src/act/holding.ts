import { add, between, dot, inverse, length, scaled, sub, times, turned } from '../figure/math.js'
import type { Pose, Quat, Vec3 } from '../figure/types.js'
import type { Carry, Grasp } from './grasp.js'
import type { Carried } from './hips.js'
import { armTo, blendArm } from './limbs.js'
import { clamp, forward, headingOf, leftward, mix, near, pitch, slerp, smooth, span, yaw } from './math.js'
import type { Body, Rig, Side } from './rig.js'
import { kept } from './swing.js'
import type { Told } from './told.js'

/** A place where a thing stands, upright, and how it is turned there in degrees. */
export interface Spot {
  at: Vec3
  facing: number
}

/** How a hand has a thing where it takes it or puts it down, so that the wrist can do it (`comingTo`). */
export interface Coming {
  /** The hand closed round it there: at a slant round something that stands, as steep as the forearm needs. */
  grasp: Grasp
  /** Degrees the elbow goes up and out there, about the line from shoulder to wrist. */
  lift: number
}

/** One thing in one hand, from where it stood to where it is put. */
export interface Hold {
  thing: string
  side: Side
  carry: Carry
  /** How thick it is where the fingers close round it, in metres. */
  thick: number
  /** How it is in the hand while they carry it. */
  grasp: Grasp
  /** The point of the thing that is in the middle of the closed fingers, in the thing's own axes. */
  by: Vec3
  /** Where it stands before; without, it is in the hand from `taken` on. */
  from?: Spot & Coming
  /** The seconds the hand sets off and has it. */
  start: number
  taken: number
  /** Where it is put, the seconds the hand sets off for that and the thing stands there. */
  put?: { to: Vec3; start: number; down: number } & Coming
}

/** Seconds of taking and putting: the hand gets there, the fingers close or open, the arm goes back. */
export const TAKING = { reach: 0.65, close: 0.25, back: 0.6 }
export const PUTTING = { reach: 0.75, open: 0.25, back: 0.6 }
/** Seconds an arm needs to get ready for something that is in the hand from a second on. */
const READY = 0.5

/** The way the hand comes to a place at a second: from the shoulder there, or along a handle that lies across. */
function comes(told: Told, hold: Hold, t: number, to: Vec3, lies?: number): number {
  const { rig, legs } = told
  const { x, z, heading } = legs.at(t)
  if (hold.carry === 'hanging') {
    if (lies === undefined) return heading
    const turn = near(heading, lies)
    return Math.abs(turn - heading) > 90 ? turn - 180 : turn
  }
  const shoulder = turned(yaw(heading), rig.rest[rig.arms[hold.side].arm]!)
  const ahead = scaled(forward(heading), 0.5 * rig.arms[hold.side].upper)
  const way = headingOf(to[0] - x - shoulder[0] + ahead[0], to[2] - z - shoulder[2] + ahead[2])
  return heading + clamp(near(heading, way) - heading, -60, 60)
}

/** How a held thing is turned against the way the hand points: as it stood when the hand came to it. */
function askew(told: Told, hold: Hold): number {
  const { from, taken } = hold
  return from ? from.facing - comes(told, hold, taken, from.at, from.facing) : 0
}

/** Where a thing stands that was put down. */
export function putAt(told: Told, hold: Hold): Spot {
  const { to, down } = hold.put!
  return { at: to, facing: comes(told, hold, down, to) + askew(told, hold) }
}

/** The point between the closed fingers of a pose of that second, where a thing is held. */
export function gripIn(told: Told, hold: Hold, t: number, pose: Pose): Vec3 {
  const wrist = jointIn(told.rig, pose, told.rig.arms[hold.side].hand)
  return add(wrist.at, turned(wrist.turn, graspAt(told, hold, t).at))
}

/** Where a chest faces, from where its left is: one that is bent all the way down has its front to the floor or behind it. */
function facingOf(chest: Quat): number {
  const [x, , z] = turned(chest, [1, 0, 0])
  return headingOf(-z, x)
}

/**
 * What hangs from a hand has its y up, however a gesture turns the hand: the shortest way back from how the hand has it.
 * That way is any way for a hand that points up, so from there on the thing is turned as the chest is.
 */
function upright(told: Told, hold: Hold, pose: Pose, held: Quat): Quat {
  const up = turned(held, [0, 1, 0])
  const turn = times(between(up, [0, 1, 0]), held)
  if (up[1] > 0.5) return turn
  const chest = facingOf(jointIn(told.rig, pose, told.rig.joint.spine_3).turn)
  return slerp(yaw(chest + askew(told, hold)), turn, smooth(span(up[1], 0, 0.5)))
}

/** How far a thing swings under the hand: metres along x and z, and how far below the hand it hangs. */
export interface Swung {
  by: [x: number, z: number]
  long: number
  /** 0 to 1. */
  share: number
}

/** The turn a swing gives a thing that hangs: about the hand, less towards the leg beside it. */
function tilted({ rig }: Told, { side }: Hold, pose: Pose, { by: [x, z], long, share }: Swung): Quat {
  const facing = facingOf(jointIn(rig, pose, rig.joint.spine_3).turn)
  const [ahead, out] = [forward(facing), scaled(leftward(facing), side === 'left' ? 1 : -1)]
  const slope: Vec3 = [x / long, 0, z / long]
  const [a, o] = kept(dot(slope, ahead), dot(slope, out))
  const to = add(scaled(ahead, a * share), scaled(out, o * share))
  return between([0, 1, 0], [-to[0], 1, -to[2]])
}

/** Where a thing is that a hand holds in a pose of that second: turned with the hand, or hanging from it. */
export function thingIn(told: Told, hold: Hold, t: number, pose: Pose, swung?: Swung): { at: Vec3; turn: Quat } {
  const hand = jointIn(told.rig, pose, told.rig.arms[hold.side].hand).turn
  const { mount } = graspAt(told, hold, t)
  let turn = times(times(hand, mount), yaw(askew(told, hold)))
  if (hold.carry === 'hanging') turn = upright(told, hold, pose, turn)
  if (swung) turn = times(tilted(told, hold, pose, swung), turn)
  return { at: sub(gripIn(told, hold, t, pose), turned(turn, hold.by)), turn }
}

/** Where a joint of a pose is and how it stands in the world. */
export function jointIn(rig: Rig, pose: Pose, j: number): { at: Vec3; turn: Quat } {
  const own: Quat = [pose.turns[j * 4]!, pose.turns[j * 4 + 1]!, pose.turns[j * 4 + 2]!, pose.turns[j * 4 + 3]!]
  const parent = rig.parent[j]!
  if (parent < 0) return { at: pose.root, turn: own }
  const under = jointIn(rig, pose, parent)
  return { at: add(under.at, turned(under.turn, rig.offset[j]!)), turn: times(under.turn, own) }
}

/** A hand on its way to a thing or a place and back, as it is at a second. */
export interface Visit extends Coming {
  hold: Hold
  /** Where the wrist has to be there, and how the hand stands. */
  wrist: Vec3
  hand: Quat
  /** The point the fingers close round, for the eyes. */
  thing: Vec3
  /** The height the thing stands at: up to there may be a table or a shelf. */
  stands: number
  /** 0 to 1: how far the hand is on its way there. */
  share: number
  /** Whether the thing is in the hand. */
  full: boolean
}

function visit(told: Told, hold: Hold, t: number, putting: boolean): Visit | undefined {
  const second = putting ? hold.put!.down : hold.taken
  const { start } = putting ? hold.put! : hold
  const { reach, back } = putting ? PUTTING : TAKING
  const leaves = second + (putting ? PUTTING.open : 0)
  if (t <= start || t >= leaves + back) return undefined
  const { grasp, lift } = putting ? hold.put! : hold.from!
  const spot = putting ? putAt(told, hold) : hold.from!
  const points = comes(told, hold, second, spot.at, putting ? undefined : spot.facing)
  const hand = times(yaw(points), inverse(grasp.mount))
  const thing = add(spot.at, turned(yaw(spot.facing), hold.by))
  return {
    ...{ hold, hand, thing, grasp, lift, stands: spot.at[1], wrist: sub(thing, turned(hand, grasp.at)) },
    share: Math.min(span(t, start, start + reach), 1 - span(t, leaves, leaves + back)),
    full: putting ? t < second : t >= second,
  }
}

const visitsOf = (told: Told, hold: Hold, t: number): Visit[] =>
  [hold.from && visit(told, hold, t, false), hold.put && visit(told, hold, t, true)].filter((v) => v !== undefined)

/** All hands on their way at a second. */
export const visitsAt = (told: Told, t: number): Visit[] => told.holds.flatMap((hold) => visitsOf(told, hold, t))

/**
 * How far a hand is turned to how it stands at the place: one that has the thing before it is quite there and until it is
 * well away, an empty one only as it gets there, or it would be level while the forearm still hangs.
 */
const turnedBy = ({ share, full }: Visit): number => smooth(full ? share / 0.75 : share)

/**
 * The share of the way by which a hand is up at most, and from which on it goes ahead then. An empty one can not be up
 * sooner without a wrist that is bent too far; one with a thing has to be, or the thing goes through the edge.
 */
const FIRST = { empty: { up: 0.8, ahead: 0.5 }, full: { up: 0.6, ahead: 0.4 } }

/**
 * Where a hand is on its way. One that comes from below what the thing stands on goes up first and ahead then, and back the
 * other way round: else it would go through the edge of a table or a shelf.
 */
function wayTo({ wrist, share, stands, full, hold }: Visit, from: Vec3, hand: number): Vec3 {
  const lowest = from[1] - (full ? Math.max(hand, hold.by[1]) : hand)
  const under = smooth((stands - lowest) / hand || 0)
  const first = full ? FIRST.full : FIRST.empty
  const up = smooth(span(share, 0, 1 - (1 - first.up) * under))
  const ahead = smooth(span(share, first.ahead * under, 1))
  const [x, , z] = mix(from, wrist, ahead)
  return [x, mix(from, wrist, up)[1], z]
}

/**
 * How a thing is in the hand after these ways to and from it: as they carry it, and near a place as it is taken or put
 * there. From one to the other hand and fingers go round it while it stays as it is.
 */
function graspBy(carried: Grasp, visits: readonly Visit[]): Grasp {
  return visits.reduce((had, visit) => {
    const { grasp } = visit
    if (grasp === had) return had
    const weight = turnedBy(visit)
    const goes = (from: Grasp['closed'], to: Grasp['closed']): Grasp['closed'] =>
      from.map(([j, turn], i) => [j, slerp(turn, to[i]![1], weight)])
    return {
      at: mix(had.at, grasp.at, weight),
      mount: slerp(had.mount, grasp.mount, weight),
      closed: goes(had.closed, grasp.closed),
      coming: goes(had.coming, grasp.coming),
      low: grasp.low,
    }
  }, carried)
}

/** The grasp of what a hand has at a second, as it is carried; `hold`'s while it has nothing. */
const carriedIn = (told: Told, hold: Hold, t: number): Grasp =>
  (told.holds.findLast((one) => one.side === hold.side && one.taken <= t && !(one.put && one.put.down <= t)) ?? hold)
    .grasp

/** How a hand has its thing at a second. It may still be on its way back from where it put another one down. */
const graspAt = (told: Told, hold: Hold, t: number): Grasp =>
  graspBy(
    carriedIn(told, hold, t),
    visitsAt(told, t).filter((visit) => visit.hold.side === hold.side),
  )

/**
 * What the eyes of somebody who takes or puts something are on, and how much, 0 to 1. From one thing to the next they go
 * as the hands do.
 */
export function eyedAt(visits: readonly Visit[]): { place: Vec3; drawn: number } | undefined {
  let place: Vec3 = [0, 0, 0]
  let sum = 0
  let drawn = 0
  for (const { thing, share } of visits) {
    const weight = smooth(share)
    place = add(place, scaled(thing, weight))
    sum += weight
    drawn = Math.max(drawn, smooth(share / 0.6))
  }
  return sum > 0 ? { place: scaled(place, 1 / sum), drawn } : undefined
}

/** How far somebody bends at most to reach something: degrees of the hips and of the back, and the hips back and down. */
const STOOP = { hips: 48, back: 36, away: 0.15, down: 0.45 }
const lengthOf = (rig: Rig, side: Side) => rig.arms[side].upper + rig.arms[side].fore

/** Shares of the bend that are tried first, one so far from the next. */
const TRIED = 0.125

/** The least bend, 0 to 1, with which nothing is missing any more; where that is never so, the one that misses least. */
function leastBend(missing: (bend: number) => number): number {
  let best = 0
  let least = missing(0)
  for (let bend = TRIED; bend <= 1 && least > 0; bend += TRIED) {
    const now = missing(bend)
    if (now >= least) continue
    best = bend
    least = now
  }
  if (least > 0) {
    // Between the tries around the best one there may be a better one, if only by a little.
    let [low, high] = [Math.max(0, best - TRIED), Math.min(1, best + TRIED)]
    for (let i = 0; i < 12; i++) {
      const third = (high - low) / 3
      if (missing(low + third) <= missing(high - third)) high -= third
      else low += third
    }
    if (missing(low) > 0 && missing(high) > 0) return missing(low) <= missing(high) ? low : high
    best = missing(low) <= 0 ? low : high
  }
  if (best === 0) return 0
  let [low, high] = [Math.max(0, best - TRIED), best]
  while (high - low > 1e-3) {
    const middle = (low + high) / 2
    if (missing(middle) > 0) low = middle
    else high = middle
  }
  return high
}

/**
 * Bends the body as far as an arm needs to get to a thing: hips and back forward, the hips away from it and, for what is
 * low, down. Answers the degrees the chest is bent.
 */
export function stoop(frame: Body, told: Told, visits: readonly Visit[], { ahead, sitting }: Carried): number {
  if (!visits.length) return 0
  const { rig } = told
  const spine = [rig.joint.spine_1, rig.joint.spine_2, rig.joint.spine_3]
  const [root, hips, backs] = [frame.root, frame.get(0), spine.map((j) => frame.get(j))]
  const stands = 1 - sitting.weight
  const bend = (share: number) => {
    const down = -STOOP.down * share ** 3 * rig.legLength * stands
    frame.move(add(root, add(scaled(ahead, -STOOP.away * share * rig.scale * stands), [0, down, 0])))
    frame.set(0, times(hips, pitch(STOOP.hips * share)))
    spine.forEach((j, i) => frame.set(j, times(backs[i]!, pitch((STOOP.back / 3) * share))))
  }
  let most = 0
  for (const { hold, wrist, share } of visits) {
    const reach = 0.95 * lengthOf(rig, hold.side)
    const arm = rig.arms[hold.side]
    const missing = (at: number) => {
      bend(at)
      return length(sub(wrist, frame.startOf(arm, sub(wrist, frame.place(arm.arm))))) - reach
    }
    most = Math.max(most, leastBend(missing) * smooth(share))
  }
  bend(most)
  return (STOOP.hips + STOOP.back) * most
}

/** Whether a thing is in a hand at a second, 0 to 1: an arm gets ready before a thing that is there from a second on. */
function carries({ from, taken, put }: Hold, t: number): number {
  if (put && t >= put.down) return 0
  return from ? Number(t >= taken) : smooth(span(t, taken - READY, taken))
}

/** The arms with something in the hand, as they are held while nobody asks more of them. */
export function carryThings(frame: Body, told: Told, t: number, { sitting }: Carried): void {
  const { rig } = told
  for (const hold of told.holds) {
    const weight = carries(hold, t)
    if (weight === 0) continue
    const arm = rig.arms[hold.side]
    const facing = facingOf(frame.world(rig.joint.spine_3))
    const [ahead, out] = [forward(facing), scaled(leftward(facing), hold.side === 'left' ? 1 : -1)]
    const shoulder = frame.place(arm.arm)
    let from: Vec3
    if (hold.carry === 'upright') {
      const up = (0.12 * sitting.weight - 0.88) * arm.upper
      from = add([0, up, 0], add(scaled(ahead, 0.25 * arm.upper + 0.9 * arm.fore), scaled(out, 0.01)))
    } else {
      // What hangs from a hand slows its swing.
      const swing = 0.3 * dot(sub(frame.place(arm.hand), shoulder), ahead)
      const whole = lengthOf(rig, hold.side)
      const wide = 0.23 + 0.1 * sitting.weight
      from = add([0, -0.96 * whole, 0], add(scaled(ahead, swing), scaled(out, wide * whole)))
    }
    const pole = add(scaled(ahead, -1), scaled(out, 0.25))
    blendArm(
      frame,
      arm,
      armTo(frame, arm, (start) => add(start, from), pole),
      weight,
    )
    const hand = times(yaw(facing), inverse(hold.grasp.mount))
    frame.stand(arm.hand, slerp(frame.world(arm.hand), hand, weight))
  }
}

/** The hands on their way to a thing, and the fingers of every hand that has one: over all else the arms do. */
export function fetchThings(
  frame: Body,
  told: Told,
  t: number,
  visits: readonly Visit[],
  { ahead, aside }: Carried,
): void {
  const { rig } = told
  visits.forEach((visit, i) => {
    const { hold, hand, grasp, lift, share, full } = visit
    const arm = rig.arms[hold.side]
    const out = hold.side === 'left' ? 1 : -1
    const long = length(hold.grasp.at)
    const fingers = length(sub(rig.rest[rig.joint[`${hold.side}_hand_middle_4`]]!, rig.rest[arm.hand]!))
    // An empty hand comes from behind the thing and leaves that way; one that has it lifts it off and sets it down.
    const off = full ? ([0, 0.6 * long, 0] as const) : scaled(turned(hand, grasp.at), -1)
    const last = 1 - smooth(span(share, 0.45, 1))
    const to = add(wayTo(visit, frame.place(arm.hand), fingers), scaled(off, last * smooth(share / 0.45)))
    const pole = add(scaled(aside, 0.7 * out), add(scaled(ahead, -0.5), [0, -0.5, 0]))
    // The thing goes from how it stands in this hand to how it stands there, and the hand round it.
    const ways = visits.slice(0, i + 1).filter((v) => v.hold.side === hold.side)
    const carried = carriedIn(told, hold, t)
    const [had, has] = [graspBy(carried, ways.slice(0, -1)), graspBy(carried, ways)]
    const thing = slerp(times(frame.world(arm.hand), had.mount), times(hand, grasp.mount), turnedBy(visit))
    blendArm(frame, arm, armTo(frame, arm, to, pole, lift * smooth(share)), smooth(share / 0.3))
    frame.stand(arm.hand, times(thing, inverse(has.mount)))
  })
  for (const hold of told.holds) {
    const { taken, put, from } = hold
    const ways = visits.filter((v) => v.hold === hold)
    const share = Math.max(carries(hold, t), ...ways.map((v) => smooth(v.share)))
    if (share === 0) continue
    const { closed, coming } = graspBy(hold.grasp, ways)
    const shuts = from ? smooth(span(t, taken - TAKING.close, taken)) : 1
    const opens = put ? smooth(span(t, put.down, put.down + PUTTING.open)) : 0
    closed.forEach(([j, turn], i) => {
      frame.set(j, slerp(frame.get(j), slerp(coming[i]![1], turn, shuts * (1 - opens)), share))
    })
  }
}
