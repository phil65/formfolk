import { about } from '../figure/math.js'
import type { Quat, Vec3 } from '../figure/types.js'

export const RAD = Math.PI / 180

export const clamp = (x: number, low = 0, high = 1): number => Math.min(high, Math.max(low, x))
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
]

export const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
/** Three numbers, none missing: each is looked at, as `every` passes over the holes of a list. */
export const isPlace = (v: unknown): v is Vec3 =>
  Array.isArray(v) && v.length === 3 && finite(v[0]) && finite(v[1]) && finite(v[2])

/** How far `t` is from one number to another, 0 to 1. */
export const span = (t: number, from: number, to: number): number =>
  to <= from ? (t >= to ? 1 : 0) : clamp((t - from) / (to - from))

/** 0 to 1, slow at both ends. */
export function smooth(x: number): number {
  const c = clamp(x)
  return c * c * (3 - 2 * c)
}

/** How something travels from one key to the next. */
export const EASES = ['smooth', 'linear', 'in', 'out', 'hold', 'past', 'wind'] as const
export type Ease = (typeof EASES)[number]

const BACK = 1.70158

/**
 * How far along something is at a share `x` of the time, by its ease: `in` sets off slowly and arrives fast (a blow),
 * `out` sets off fast and arrives slowly (a landing), `hold` stays and jumps, `past` goes a tenth beyond and comes
 * back, `wind` goes a tenth back before it sets off.
 */
export function eased(ease: Ease, x: number): number {
  const c = clamp(x)
  if (ease === 'linear') return c
  if (ease === 'in') return c * c * c
  if (ease === 'out') return 1 - (1 - c) ** 3
  if (ease === 'hold') return c < 1 ? 0 : 1
  if (ease === 'past') return 1 + (BACK + 1) * (c - 1) ** 3 + BACK * (c - 1) ** 2
  if (ease === 'wind') return (BACK + 1) * c ** 3 - BACK * c * c
  return c * c * (3 - 2 * c)
}

/** `to` as the angle nearest to `from`, in degrees. */
export const near = (from: number, to: number): number => from + ((((to - from) % 360) + 540) % 360) - 180

/** Degrees about y: 0 looks along +z, positive turns to +x, the person's left. */
export const yaw = (degrees: number): Quat => about([0, 1, 0], degrees)
/** Degrees about x: positive bows forward. */
export const pitch = (degrees: number): Quat => about([1, 0, 0], degrees)
/** Degrees about z: positive lifts the person's left side. */
export const roll = (degrees: number): Quat => about([0, 0, 1], degrees)

/** Where somebody who faces `degrees` looks, and where their left is. */
export const forward = (degrees: number): Vec3 => [Math.sin(degrees * RAD), 0, Math.cos(degrees * RAD)]
export const leftward = (degrees: number): Vec3 => [Math.cos(degrees * RAD), 0, -Math.sin(degrees * RAD)]
/** The facing of a direction on the ground, in degrees. */
export const headingOf = (x: number, z: number): number => Math.atan2(x, z) / RAD

/** From one turn to another along the shortest way. */
export function slerp(a: Quat, b: Quat, t: number): Quat {
  if (t <= 0) return a
  if (t >= 1) return b
  return slerpPast(a, b, t)
}

/** The same way from one turn to another, also before the first (`t` below 0) and past the second (above 1). */
export function slerpPast(a: Quat, b: Quat, t: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  const sign = d < 0 ? -1 : 1
  d *= sign
  let p = 1 - t
  let q = t
  if (d < 0.9995) {
    const angle = Math.acos(d)
    const s = Math.sin(angle)
    p = Math.sin((1 - t) * angle) / s
    q = Math.sin(t * angle) / s
  }
  q *= sign
  const out: [number, number, number, number] = [
    p * a[0] + q * b[0],
    p * a[1] + q * b[1],
    p * a[2] + q * b[2],
    p * a[3] + q * b[3],
  ]
  const n = Math.hypot(out[0], out[1], out[2], out[3]) || 1
  return [out[0] / n, out[1] / n, out[2] / n, out[3] / n]
}
