import { chance, type Who } from '../person/dice.js'
import { lerp, smooth } from './math.js'

/** -1 to 1, another number every `period` seconds and smoothly from one to the next: breath that is never even. */
export function drift(t: number, period: number, ...who: Who): number {
  const x = t / period
  const i = Math.floor(x)
  return lerp(chance(...who, i) * 2 - 1, chance(...who, i + 1) * 2 - 1, smooth(x - i))
}

/**
 * -1 to 1, held for about `period` seconds and then moved to the next within `move` seconds: a glance, weight from
 * one leg to the other. When it moves differs from time to time.
 */
export function held(t: number, period: number, move: number, ...who: Who): number {
  const i = Math.floor(t / period)
  const begins = (i + chance(...who, 'when', i) * (1 - move / period)) * period
  const before = chance(...who, i - 1) * 2 - 1
  const now = chance(...who, i) * 2 - 1
  return lerp(before, now, smooth((t - begins) / move))
}

/** One blink: shut within 70 ms, open again within 130. */
const lid = (since: number): number => {
  if (since < 0 || since > 0.23) return 0
  return since < 0.07 ? smooth(since / 0.07) : since < 0.1 ? 1 : 1 - smooth((since - 0.1) / 0.13)
}

/** How far the lids are shut by blinking, 0 to 1: about one blink every `every` seconds, now and then two. */
export function blink(t: number, every: number, ...who: Who): number {
  const i = Math.floor(t / every)
  const at = (i + 0.1 + 0.6 * chance(...who, i)) * every
  const twice = chance(...who, 'twice', i) < 0.18
  return Math.max(lid(t - at), twice ? lid(t - at - 0.34) : 0)
}
