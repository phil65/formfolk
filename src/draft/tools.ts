/** Small sums for whoever writes a look, and for what draws one: pure, the same in every engine. */
import { mix, rgb } from '../figure/colors.js'
import type { Color } from '../person/types.js'
import type { Curve, CurvePoints } from './types.js'

export const clamp = (x: number, low = 0, high = 1): number => Math.min(high, Math.max(low, x))
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
/** 0 up to `from`, 1 after `to`, slow at both ends. */
export function smooth(x: number, from = 0, to = 1): number {
  const t = clamp((x - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/** Cosine and sine of a share of a full turn. Only sums and products, so that every engine gives the same bytes. */
export function around(share: number): [cos: number, sin: number] {
  const x = (share - Math.round(share)) * 2 * Math.PI
  let [cos, sin, term] = [0, 0, 1]
  for (let n = 0; n < 26; n++) {
    const sign = n % 4 < 2 ? 1 : -1
    if (n % 2) sin += sign * term
    else cos += sign * term
    term *= x / (n + 1)
  }
  return [cos, sin]
}

/** A colour on the way from one to another. */
export function blend(a: Color, b: Color, share: number): Color {
  const bytes = mix(rgb(a), rgb(b), clamp(share)).map((n) => Math.round(n).toString(16).padStart(2, '0'))
  return `#${bytes.join('')}`
}

/** A curve through what a function gives at so many places. */
export const sampled = (from: number, to: number, steps: number, value: (at: number) => number): CurvePoints =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const at = lerp(from, to, i / steps)
    return [at, value(at)] as const
  })

const isEased = (curve: Curve): curve is { eased: CurvePoints } => typeof curve === 'object' && 'eased' in curve
/** The points of a curve; a number is one point. */
export const pointsOf = (curve: Curve): CurvePoints =>
  typeof curve === 'number' ? [[0, curve]] : isEased(curve) ? curve.eased : curve

/** What a curve says at a place: before its first point and after its last one it stays as it is there. */
export function valueAt(curve: Curve, at: number): number {
  const points = pointsOf(curve)
  const next = points.findIndex(([x]) => x >= at)
  if (next <= 0) return points[next === 0 ? 0 : points.length - 1]![1]
  const [a, b] = [points[next - 1]!, points[next]!]
  const t = (at - a[0]) / (b[0] - a[0])
  return lerp(a[1], b[1], isEased(curve) ? smooth(t) : t)
}

/** Data with every number cut to a thousandth of a millimetre: as text it is a third shorter. */
export function rounded<T>(value: T): T {
  if (typeof value === 'number') return (Math.round(value * 1e6) / 1e6 + 0) as T
  if (Array.isArray(value)) return value.map(rounded) as T
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, rounded(one)])) as T
}
