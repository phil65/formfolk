import { length, sub } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import type { Actor } from './actor.js'
import { armLength, clashesOf, covered } from './clashes.js'
import { depthIn, type Form, formsOf, handPoints } from './forms.js'
import { jumps, type Moment, momentOf, type MotionPart, slid, type Stance, stanceAt, sunk } from './moments.js'
import { type Side, SIDES } from './rig.js'
import { type Held, joined, runsOf } from './spans.js'
import { shown, type Heard, toldOf } from './told.js'
import { passing, tooFar, wristAdvice, wristsIn, wristWords } from './wrists.js'

export type { MotionPart }

/** Something in how an actor moves that looks wrong. */
export interface MotionFinding {
  /**
   * `slide`: a foot that is on the ground moves over it. `ground`: a foot is under the ground. `jump`: a part is
   * somewhere else at once. `reach`: a hand does not get where it was told. `inside`: a hand is in the own head or
   * trunk. `clash`: two orders want the same arm, and one of them does not show. `wrist`: a hand is bent or turned
   * against its forearm farther than a wrist and a forearm go.
   */
  kind: 'slide' | 'ground' | 'jump' | 'reach' | 'inside' | 'clash' | 'wrist'
  part: MotionPart
  /** The seconds it holds. */
  from: number
  until: number
  /**
   * How far it slides in all, how deep it is, how far it jumps, how much is missing; for a clash its seconds, for a
   * wrist the degrees of what is farthest over what it can do.
   */
  amount: number
  unit: 'cm' | 's' | '°'
  /** All of that in words, and what to do about it. */
  message: string
}

export interface MotionReport {
  ok: boolean
  /** In the order they begin. */
  findings: MotionFinding[]
  /** One line that says what was looked at. */
  measured: string
}

export interface CheckOptions {
  /** Default 0. */
  from?: number
  /** Default one second after the last thing they were told begins or ends. */
  until?: number
  /** Seconds from one look at them to the next, at most 1/30; default 1/60. */
  step?: number
}

/** A foot on the ground that goes slower than this (metres a second) stands; up to so many metres in one go are nothing. */
const SLIDING = { speed: 0.03, far: 0.02 }
const MISSING = 0.02
/** Metres in the simple forms of `formsOf`, which are rough: the trunk's more, with a jacket that stands off. */
const DEEP = { head: 0.03, trunk: 0.06 }
/** The same thing again within so many seconds is one finding. */
const GAP = 0.5
/** Seconds a reach takes to be there (`poseOf`). */
const REACHING = 0.5
/** So many looks in one call, five minutes in sixtieths of a second: all of them are kept while it works. */
const MOST = 18_000

const s = (n: number) => String(Math.round(n * 100) / 100)
const cm = (metres: number) => Math.round(metres * 1000) / 10
const place = (p: Vec3) => `[${p.map(s).join(', ')}]`
const when = ({ from, until }: { from: number; until: number }) =>
  until - from < 0.05 ? `at ${s(from)} s` : `from ${s(from)} s to ${s(until)} s`

/** An amount in the unit its kind has. */
function sized(kind: MotionFinding['kind'], amount: number): Pick<MotionFinding, 'amount' | 'unit'> {
  if (kind === 'clash') return { amount: Math.round(amount * 100) / 100, unit: 's' }
  return kind === 'wrist' ? { amount: Math.round(amount), unit: '°' } : { amount: cm(amount), unit: 'cm' }
}

/** Everything looked at, and where what was found goes. */
interface Checked {
  actor: Actor
  told: Heard
  from: number
  until: number
  step: number
  second: (i: number) => number
  frames: Stance[]
  moments: Moment[]
  say: (kind: MotionFinding['kind'], part: MotionPart, held: Held, message: string) => void
}

/** What is wrong in how somebody moves in a span of seconds: feet, jumps, hands, wrists, and orders that want the same arm. */
export function checkMotion(actor: Actor, options: CheckOptions = {}): MotionReport {
  const told = toldOf(actor)
  if (!told) throw new Error('checkMotion needs the actor that createActor gave, not a copy of it: hand in that one')
  const { from = 0, step = 1 / 60 } = options
  const until = options.until ?? Math.max(from, endOf(told, actor.busyUntil)) + 1
  const count = looksIn(from, until, step)
  const second = (i: number) => from + i * step
  const frames = Array.from({ length: count }, (_, i) => stanceAt(actor, told.rig, second(i)))
  const moments = frames.map((frame, i) => momentOf(told, frame, second(i)))
  const findings: MotionFinding[] = []
  const say: Checked['say'] = (kind, part, held, message) => {
    const [start, end] = [held.from, held.until].map((t) => Math.round(t * 1000) / 1000) as [number, number]
    findings.push({ kind, part, from: start, until: end, ...sized(kind, held.amount), message })
  }
  const checked = { actor, told, from, until, step, second, frames, moments, say }
  checkFeet(checked, checkJumps(checked))
  checkReaches(checked)
  checkInside(checked)
  checkWrists(checked)
  checkClashes(checked)
  findings.sort((a, b) => a.from - b.from)
  return {
    ok: findings.length === 0,
    findings,
    measured: `${actor.figure.name ?? 'The person'} from ${s(from)} s to ${s(until)} s, looked at ${count} times: feet on the ground, jumps of hips, head, hands and feet, where hands reach (${told.reaches.length} told), hands in head or trunk, how far wrists bend and forearms turn, orders for the same arm.`,
  }
}

function looksIn(from: number, until: number, step: number): number {
  if (!Number.isFinite(from) || !Number.isFinite(until) || until <= from) {
    throw new Error(`Nothing can be checked from ${from} to ${until}: write two seconds, until after from`)
  }
  if (!(step > 0 && step <= 1 / 30 + 1e-9)) {
    throw new Error(`step can not be ${step}: write up to 1/30 of a second, or leave it out for 1/60`)
  }
  const count = Math.floor((until - from) / step + 1e-6) + 1
  if (count > MOST) {
    throw new Error(
      `${s(until - from)} s in steps of ${step} s are ${count} looks, more than ${MOST}: check a shorter span from-until at a time`,
    )
  }
  return count
}

/** The second at which the last thing told begins or ends: `busyUntil` knows nothing of what stays. */
function endOf({ gestures, looks, points, poses, reaches }: Heard, busy: number): number {
  const all = [...gestures, ...looks, ...points, ...poses, ...reaches]
  return Math.max(busy, ...all.flatMap(({ at, until }) => (Number.isFinite(until) ? [at, until] : [at])))
}

/** Whether two things hold at the same time, or so nearly that they are one event. */
const overlap = (a: Held, b: Held): boolean => a.from <= b.until + 0.05 && b.from <= a.until + 0.05

/** Jumps of the whole body, else of its parts. Answers them by their part: a foot that jumps does not slide as well. */
function checkJumps({ moments, step, second, say }: Checked): Map<MotionPart, Held[]> {
  const advice =
    'give what begins or ends there more time (a pose blend: 0.4; a gesture and a turn their own: leave until and seconds out), and let a place they reach for or point at move without a jump'
  const of = (at: Vec3[]) => joined(runsOf(jumps(at, step), second), GAP / 2)
  const whole = of(moments.map(({ root }) => root))
  const found = new Map<MotionPart, Held[]>([['hips', whole]])
  for (const held of whole) {
    say('jump', 'hips', held, `The whole body jumps ${cm(held.amount)} cm ${when(held)}: ${advice}.`)
  }
  for (const part of ['head', 'left hand', 'right hand', 'left foot', 'right foot'] as const) {
    const own = of(moments.map(({ parts }) => parts[part])).filter((held) => !whole.some((one) => overlap(one, held)))
    found.set(part, own)
    for (const held of own) say('jump', part, held, `The ${part} jumps ${cm(held.amount)} cm ${when(held)}: ${advice}.`)
  }
  return found
}

function checkFeet({ told, moments, step, second, say }: Checked, jumped: Map<MotionPart, Held[]>): void {
  /** A pose is over everything the legs do; else only a gesture made as data moves them. */
  const why = (held: Held) =>
    told.poses.some((pose) => pose.at <= held.until && held.from <= pose.until + pose.blend)
      ? 'a pose puts the feet where it has them and knows nothing of steps, of the ground, or of where they stood. Have them stand still on level ground for it and show them once it is taken, begin in it (at the first second, with blend: 0), or leave it out'
      : 'something moves the legs that knows nothing of the steps. Leave the legs out of the gesture, or give it before or after they go'
  for (const side of SIDES) {
    const part = `${side} foot` as const
    const steps = moments.map((now, i) => (i ? slid(moments[i - 1]!, now, side) : 0))
    const slides = runsOf(
      steps.map((far) => (far > SLIDING.speed * step ? far : 0)),
      second,
      true,
    )
    const jumping = [...jumped.get('hips')!, ...jumped.get(part)!]
    const real = slides.filter((held) => held.amount > SLIDING.far && !jumping.some((one) => overlap(one, held)))
    for (const held of joined(real, GAP, true)) {
      say('slide', part, held, `The ${part} slides ${cm(held.amount)} cm over the ground ${when(held)}: ${why(held)}.`)
    }
    const deep = moments.map((now) => sunk(now, side, told.legs.ground))
    for (const held of joined(runsOf(deep, second), GAP)) {
      say(
        'ground',
        part,
        held,
        `The ${part} is up to ${cm(held.amount)} cm under the ground ${when(held)}: ${why(held)}.`,
      )
    }
  }
}

function checkReaches(checked: Checked): void {
  const { actor, told, from, until, second, frames, say } = checked
  const { rig } = told
  for (const reach of told.reaches) {
    const side = reach.side()
    const { arm, hand } = rig.arms[side]
    const part = `${side} hand` as const
    const long = armLength(rig, side)
    const measured = (frame: Stance, t: number) => {
      const to = typeof reach.where === 'function' ? reach.where(t) : reach.where
      return { to, far: length(sub(to, frame.place(arm))), missing: length(sub(to, frame.place(hand))) }
    }
    const there = (t: number) => shown(t, reach, REACHING, REACHING) > 0.999 && !covered(told, side, reach, t)
    const looks = frames.map((frame, i) => (there(second(i)) ? measured(frame, second(i)) : undefined))
    const missing = looks.map((one) => (one && one.far > long && one.missing > MISSING ? one.missing : 0))
    const held = joined(runsOf(missing, second), GAP)
    for (const one of held) {
      const { to, far } = looks[missing.indexOf(one.amount)]!
      const leaves = reach.until === Infinity ? ', or an until if they let go before' : ''
      say(
        'reach',
        part,
        one,
        `The ${part} does not get to ${place(to)} ${when(one)}, up to ${cm(one.amount)} cm are missing: the place is ${cm(far)} cm from the shoulder, and the arm is ${cm(long)} cm long. Have them go nearer before, or write a place within the arm's length${leaves}.`,
      )
    }
    // A reach shorter than the hand's way is looked at where it ends: no moment above had it all the way there.
    if (held.length || reach.until - reach.at >= REACHING || reach.until <= reach.at) continue
    if (reach.at < from || reach.until > until) continue
    const last = measured(stanceAt(actor, rig, reach.until), reach.until)
    if (last.missing <= MISSING) continue
    say(
      'reach',
      part,
      { from: reach.at, until: reach.until, amount: last.missing },
      `The ${part} is still ${cm(last.missing)} cm from ${place(last.to)} when its reach ends at ${s(reach.until)} s: it takes ${REACHING} s to get there. Write until: ${s(reach.at + 2 * REACHING)} or later${last.far > long ? `, and a place within the arm's length: this one is ${cm(last.far)} cm from the shoulder, and the arm is ${cm(long)} cm long` : ''}.`,
    )
  }
}

function checkInside({ actor, told, second, frames, say }: Checked): void {
  const forms = formsOf(actor.figure)
  const deepest = (frame: Stance, side: Side, part: Form['part']) => {
    const points = handPoints(told.rig, side).map((joint) => frame.place(joint))
    const deep = forms.flatMap((form) => (form.part === part ? points.map((at) => depthIn(form, frame, at)) : []))
    return Math.max(0, ...deep)
  }
  for (const side of SIDES) {
    for (const part of ['head', 'trunk'] as const) {
      const depths = frames.map((frame) => deepest(frame, side, part))
      const deep = depths.map((depth) => (depth > DEEP[part] ? depth : 0))
      for (const held of joined(runsOf(deep, second), GAP)) {
        say(
          'inside',
          `${side} hand`,
          held,
          `The ${side} hand is about ${cm(held.amount)} cm inside their own ${part} ${when(held)}: write a place farther from the body for it (the wrist gets there, the fingers go on from it), or take another gesture.`,
        )
      }
    }
  }
}

function checkWrists({ told, second, frames, say }: Checked): void {
  for (const side of SIDES) {
    const wrists = wristsIn(told.rig, side, frames)
    const far = tooFar(wrists)
    const real = runsOf(far, second).filter((held) => !passing(held))
    for (const held of joined(real, GAP)) {
      const looks = [...far.keys()].filter((i) => far[i] && held.from <= second(i) && second(i) <= held.until)
      // What to do is said for the middle of that time: at its ends the hand is on its way.
      const middle = looks[looks.length >> 1]!
      const { worst, words } = wristWords(looks.map((i) => wrists[i]!))
      const advice = wristAdvice(told, side, second(middle), frames[middle]!)
      const message = `The ${side} hand is ${words} against its forearm ${when(held)}: ${advice}.`
      say('wrist', `${side} hand`, { ...held, amount: worst }, message)
    }
  }
}

function checkClashes({ told, from, until, say }: Checked): void {
  for (const { side, under, over, ...both } of clashesOf(told, from, until)) {
    const held = { ...both, amount: both.until - both.from }
    const posed = over.what === 'pose'
    const ends = posed ? 'End the pose before (until, or { pose: "none" })' : 'Have one end before the other begins'
    const other = posed ? '' : `, or give one of them to the other hand (hand: "${side === 'left' ? 'right' : 'left'}")`
    say(
      'clash',
      `${side} hand`,
      held,
      `Two orders want the ${side} arm ${when(held)}, the ${under.what} that begins at ${s(under.at)} s and the ${over.what} that begins at ${s(over.at)} s: only the ${over.what} shows. ${ends}${other}.`,
    )
  }
}
