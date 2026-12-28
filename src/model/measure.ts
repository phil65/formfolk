import { type Point, placed, pointOf } from './points.js'
import type { MeasureDef, ModelData } from './read.js'

/** One measure, ready to be taken: its points and how their places make a length. */
export type Taker =
  | { type: 'girth'; points: Point[]; u: number[]; w: number[] }
  | { type: 'span'; top: Point[]; bottom: Point[] }
  | { type: 'path'; segments: [Point, Point][] }

export function takerOf(model: ModelData, def: MeasureDef, modes: readonly number[]): Taker {
  const point = (combo: Parameters<typeof pointOf>[1]) => pointOf(model, combo, modes)
  if (def.type === 'girth') {
    const points = def.points.map(([a, b, t]) =>
      point([
        ['vertex', a, 1 - t],
        ['vertex', b, t],
      ]),
    )
    return { type: 'girth', points, u: def.u, w: def.w }
  }
  if (def.type === 'span') {
    const vertex = (v: number) => point([['vertex', v, 1]])
    return { type: 'span', top: def.top.map(vertex), bottom: def.bottom.map(vertex) }
  }
  return { type: 'path', segments: def.segments.map(([a, b]) => [point(a), point(b)]) }
}

/** The points on the outside of a ring, in order: a tape lies on these. */
function hull(at: Float64Array, u: number[], w: number[]): number[] {
  const n = at.length / 3
  const x = new Float64Array(n)
  const y = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    x[i] = at[i * 3]! * u[0]! + at[i * 3 + 1]! * u[1]! + at[i * 3 + 2]! * u[2]!
    y[i] = at[i * 3]! * w[0]! + at[i * 3 + 1]! * w[1]! + at[i * 3 + 2]! * w[2]!
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => x[a]! - x[b]! || y[a]! - y[b]! || a - b)
  const turn = (o: number, a: number, b: number) =>
    (x[a]! - x[o]!) * (y[b]! - y[o]!) - (y[a]! - y[o]!) * (x[b]! - x[o]!)
  const half = (list: number[]) => {
    const out: number[] = []
    for (const i of list) {
      while (out.length >= 2 && turn(out.at(-2)!, out.at(-1)!, i) <= 0) out.pop()
      out.push(i)
    }
    out.pop()
    return out
  }
  return [...half(order), ...half(order.toReversed())]
}

/** Adds the length from a to b to the gradient, and gives it. */
function stretch(at: Float64Array, [ia, a]: [number, Point], [ib, b]: [number, Point], gradient: Float64Array): number {
  const dx = at[ib * 3]! - at[ia * 3]!
  const dy = at[ib * 3 + 1]! - at[ia * 3 + 1]!
  const dz = at[ib * 3 + 2]! - at[ia * 3 + 2]!
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz)
  if (length === 0) return 0
  for (let k = 0; k < gradient.length; k++) {
    gradient[k]! +=
      (dx * (b.basis[k * 3]! - a.basis[k * 3]!) +
        dy * (b.basis[k * 3 + 1]! - a.basis[k * 3 + 1]!) +
        dz * (b.basis[k * 3 + 2]! - a.basis[k * 3 + 2]!)) /
      length
  }
  return length
}

/** A measure for these amounts of the modes, in metres, and how it changes with each mode. */
export function take(taker: Taker, amounts: ArrayLike<number>): { value: number; gradient: Float64Array } {
  const gradient = new Float64Array(amounts.length)
  let value = 0
  if (taker.type === 'girth') {
    const at = placed(taker.points, amounts)
    const ring = hull(at, taker.u, taker.w)
    ring.forEach((i, r) => {
      const j = ring[(r + 1) % ring.length]!
      value += stretch(at, [i, taker.points[i]!], [j, taker.points[j]!], gradient)
    })
  } else if (taker.type === 'span') {
    const top = placed(taker.top, amounts)
    const bottom = placed(taker.bottom, amounts)
    let high = 0
    let low = 0
    for (let i = 1; i < taker.top.length; i++) if (top[i * 3 + 1]! > top[high * 3 + 1]!) high = i
    for (let i = 1; i < taker.bottom.length; i++) if (bottom[i * 3 + 1]! < bottom[low * 3 + 1]!) low = i
    value = top[high * 3 + 1]! - bottom[low * 3 + 1]!
    for (let k = 0; k < gradient.length; k++) {
      gradient[k] = taker.top[high]!.basis[k * 3 + 1]! - taker.bottom[low]!.basis[k * 3 + 1]!
    }
  } else {
    for (const [a, b] of taker.segments) {
      const at = placed([a, b], amounts)
      value += stretch(at, [0, a], [1, b], gradient)
    }
  }
  return { value, gradient }
}
