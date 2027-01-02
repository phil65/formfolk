import type { Vec3 } from '../figure/types.js'
import { finite, isPlace } from './math.js'

/**
 * What every order counts on, as a call or as data. Each throws with what to write instead, and is asked before anything of
 * the order is kept.
 */

export function needPlace(order: string, field: string, v: unknown): Vec3 {
  if (isPlace(v)) return v
  throw new Error(`${order} needs ${field}: a place as three numbers in metres, [x, y, z] with y up, like [0, 0, 2]`)
}

/** A place, or a function that will say where something is. */
export function needWhere(order: string, field: string, v: unknown): void {
  if (typeof v !== 'function') needPlace(order, field, v)
}

/** What somebody shall face: degrees, a place, or a function that will say one. */
export function needHeading(order: string, field: string, v: unknown): void {
  if (finite(v) || isPlace(v) || typeof v === 'function') return
  throw new Error(`${order}.${field} must be degrees (a finite number) or a place [x, y, z]`)
}

export function needNumber(order: string, field: string, v: unknown): number {
  if (finite(v)) return v
  if (field === 'at') throw new Error(`${order} needs at as a number, not ${String(v)}`)
  throw new Error(`${order}.${field} must be a finite number, got ${String(v)}`)
}

/** A number that may be left out, in data also as null. */
export const optNumber = (order: string, field: string, v: unknown): number | undefined =>
  v === undefined || v === null ? undefined : needNumber(order, field, v)

/** When it begins and ends: an end of Infinity is as good as none. */
export function needSpan(order: string, { at, until }: { at: number; until?: number | undefined }): void {
  needNumber(order, 'at', at)
  if (until !== undefined && until !== Infinity) needNumber(order, 'until', until)
}
