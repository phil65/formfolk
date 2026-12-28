/**
 * Chance without a stream of random numbers, in which one more throw would change all after it: every number comes from
 * who asks for it, `chance(seed, 'body', 7)`. Only whole-number steps, sums and one division: the same in every engine.
 */
export type Who = (string | number)[]

/** From 0 to 1 (not included), always the same for the same words. */
export function chance(...who: Who): number {
  let s = 2166136261
  for (const letter of who.join('|')) s = Math.imul(s ^ letter.codePointAt(0)!, 16777619)
  s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d)
  s = Math.imul(s ^ (s >>> 12), 0x297a2d39)
  return ((s ^ (s >>> 15)) >>> 0) / 4294967296
}

/** Throws that make one normal number. */
const THROWS = 12

/**
 * Standard normal: 0 on average, 1 the usual distance from it, never beyond 6. A sum of twelve throws, so no logarithm
 * or cosine is asked, whose last digits differ from engine to engine.
 */
export function normal(...who: Who): number {
  let sum = 0
  for (let i = 0; i < THROWS; i++) sum += chance(...who, i)
  return sum - THROWS / 2
}

/** Between two numbers. */
export const within = ([low, high]: readonly [number, number], ...who: Who): number =>
  low + (high - low) * chance(...who)

/** A whole number from `low` to `high`, both included. */
export const whole = (low: number, high: number, ...who: Who): number =>
  low + Math.floor(chance(...who) * (high - low + 1))

export const pick = <T>(list: readonly T[], ...who: Who): T => list[Math.floor(chance(...who) * list.length)]!

/** Rounded to a millimetre, and never -0. */
export const mm = (n: number): number => Math.round(n * 1000) / 1000 + 0
