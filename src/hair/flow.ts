import { mix, type Rgb } from '../figure/colors.js'
import { add, cross, dot, scaled, unit } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import { chance } from '../person/dice.js'
import { direction, type Head } from './head.js'
import { type Fall, hang } from './fall.js'
import type { Lock } from './lock.js'

const RAD = Math.PI / 180
export const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** A hump: 0 at both ends of 0 to 1, 1 between `rise` and `fall`. */
export const hump = (t: number, rise: number, fall: number) => smooth(t / rise) * smooth((1 - t) / (1 - fall))

/** The angles of a direction, in degrees. */
export const anglesOf = (u: Vec3): { az: number; el: number } => ({
  az: Math.atan2(u[0], u[2]) / RAD,
  el: Math.asin(Math.max(-1, Math.min(1, u[1]))) / RAD,
})

/** `u` turned about an axis by degrees. */
export function turnedAbout(u: Vec3, axis: Vec3, degrees: number): Vec3 {
  const c = Math.cos(degrees * RAD)
  const s = Math.sin(degrees * RAD)
  return add(add(scaled(u, c), scaled(cross(axis, u), s)), scaled(axis, dot(axis, u) * (1 - c)))
}

/** The direction a share of the way from `a` to `b`, the short way around. */
export function between(a: Vec3, b: Vec3, share: number): Vec3 {
  const angle = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / RAD
  if (angle < 1e-6) return a
  return turnedAbout(a, unit(cross(a, b)), angle * share)
}

/** Where hair comes from: a point, or a line (a parting) from `a` to `b`. Answers the nearest place on it. */
export type Origin = (u: Vec3) => Vec3
export const whorl = (az: number, el: number): Origin => {
  const at = direction(az, el)
  return () => at
}
export function parting(a: Vec3, b: Vec3): Origin {
  const steps = Array.from({ length: 25 }, (_, i) => between(a, b, i / 24))
  return (u) => steps.reduce((best, step) => (dot(step, u) > dot(best, u) ? step : best))
}

export interface Strand {
  /** Where on the head it starts. */
  root: Vec3
  /** The way it runs over the head: about this axis, by the right hand. */
  axis: Vec3
  /** Metres from root to tip; hanging hair ends at `hang.until` if that comes first. */
  length: number
  /** Metres from one point to the next. */
  step: number
  /** Metres over the skull where it lies on the head, by the metres it has gone and the direction it is at. */
  lift(gone: number, az: number, el: number): number
  /** Width and thickness in metres, by the share of its length. */
  wide(t: number): number
  thick(t: number): number
  color: Rgb
  tip: Rgb
  /** Hair that stays on the head ends this many degrees below the hairline at the latest. */
  spill?: number
  /** Hair that leaves the head and hangs: how it falls. */
  fall?: Fall
}

/** The axis about which hair runs from an origin through a root and on. */
export const awayFrom = (origin: Vec3, root: Vec3): Vec3 => {
  const axis = cross(origin, root)
  return dot(axis, axis) < 1e-10 ? unit(cross(root, [0.3, 0.1, -1])) : unit(axis)
}

/** As much of a strand's length as fits on the head before it is too far below the hairline. */
function onHead(head: Head, strand: Strand): number {
  const pace = 0.004 * head.size
  const r = head.skull(0, 60)
  let u = strand.root
  for (let gone = 0; gone < strand.length; gone += pace) {
    const { az, el } = anglesOf(u)
    if (el < head.hairline(az) - (strand.spill ?? 3)) return Math.max(gone, 2 * pace)
    u = turnedAbout(u, strand.axis, pace / r / RAD)
  }
  return strand.length
}

/** One strand as a lock: over the skull as far as it lies on it, then hanging if it is to. */
export function lockOf(head: Head, strand: Strand): Lock {
  const lock: Lock = { points: [], out: [], wide: [], thick: [], color: strand.color, tip: strand.tip }
  const { fall } = strand
  const length = fall ? strand.length : onHead(head, strand)
  const pace = fall ? strand.step : length / Math.max(2, Math.round(length / strand.step))
  let u = strand.root
  for (let gone = 0; gone <= length + 1e-9 && lock.points.length < 60; gone += pace) {
    const { az, el } = anglesOf(u)
    const lift = strand.lift(gone, az, el)
    // Far below the hairline there is neck, not skull: the hair keeps the distance it had at the hairline.
    const [x, y, z] = direction(az, el)
    // Hair that hangs goes over the ears, hair that stays on the head ends at them.
    const r = head.skull(az, Math.max(el, head.hairline(az) - 3), Boolean(fall)) + lift
    lock.points.push([head.centre[0] + x * r, head.centre[1] + y * r, head.centre[2] + z * r])
    lock.out.push(u)
    if (fall && el < fall.below(az) && lock.points.length > 2) break
    u = turnedAbout(u, strand.axis, pace / (head.skull(az, el) + lift) / RAD)
  }
  if (fall) hang(head, lock, fall, strand.thick(0.5))
  const last = lock.points.length - 1
  for (let i = 0; i <= last; i++) {
    lock.wide.push(strand.wide(i / last))
    lock.thick.push(strand.thick(i / last))
  }
  return lock
}

/** A colour a little lighter or darker, by chance: no two locks alike. */
export function varied(color: Rgb, by: number, ...who: (string | number)[]): Rgb {
  const amount = (chance(...who) * 2 - 1) * by
  return amount > 0 ? mix(color, [255, 255, 255], amount * 0.5) : mix(color, [0, 0, 0], -amount)
}

export interface Roots {
  /** Rows from the crown down: degrees between them, and metres between roots in a row. */
  rows: number
  apart: number
  /** How far below the hairline roots still stand, in degrees (negative: they stay above it). */
  margin?: number
  seed: (string | number)[]
}

/** Roots all over the scalp, row by row from the crown down, each a little off its place by chance. */
export function rootsOf(head: Head, given: Roots): Vec3[] {
  const out: Vec3[] = []
  for (let row = 0; 90 - (row + 0.5) * given.rows > -70; row++) {
    const el = 90 - (row + 0.5) * given.rows
    const around = 2 * Math.PI * Math.cos(el * RAD) * head.skull(0, 60)
    const count = Math.max(3, Math.round(around / given.apart))
    for (let k = 0; k < count; k++) {
      const az = -180 + (360 * (k + 0.5 * (row % 2) + 0.6 * (chance(...given.seed, 'az', row, k) - 0.5))) / count
      const up = el + given.rows * 0.5 * (chance(...given.seed, 'el', row, k) - 0.5)
      if (up < head.hairline(az) - (given.margin ?? 0)) continue
      out.push(direction(az, Math.min(89.5, up)))
    }
  }
  return out
}
