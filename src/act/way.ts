import { clamp, headingOf, lerp, near, smooth } from './math.js'

/** Where somebody stands on the ground and where they face, in degrees. */
export interface Place {
  x: number
  z: number
  heading: number
}

/** A curve on the ground through some points, to walk along by metres. */
export interface Path {
  /** x and z of points close together. */
  points: Float64Array
  /** Metres from the start to each of them. */
  lengths: Float64Array
  /** Where the curve heads at each of them, in degrees, without jumps. */
  headings: Float64Array
  total: number
}

const SAMPLES = 20

/** A centripetal Catmull-Rom curve through the points: round at the points between, straight between two. */
export function pathThrough(through: readonly (readonly [number, number])[], facing: number): Path {
  const given = through.filter(
    (p, i) => i === 0 || Math.hypot(p[0] - through[i - 1]![0], p[1] - through[i - 1]![1]) > 1e-6,
  )
  const out: number[] = []
  const knot = (a: readonly [number, number], b: readonly [number, number]) =>
    Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1e-3
  for (let i = 0; i + 1 < given.length; i++) {
    const p1 = given[i]!
    const p2 = given[i + 1]!
    const p0 = given[i - 1] ?? ([2 * p1[0] - p2[0], 2 * p1[1] - p2[1]] as const)
    const p3 = given[i + 2] ?? ([2 * p2[0] - p1[0], 2 * p2[1] - p1[1]] as const)
    const t1 = knot(p0, p1)
    const t2 = t1 + knot(p1, p2)
    const t3 = t2 + knot(p2, p3)
    for (let s = i === 0 ? 0 : 1; s <= SAMPLES; s++) {
      const t = lerp(t1, t2, s / SAMPLES)
      for (const c of [0, 1] as const) {
        const a1 = ((t1 - t) * p0[c]) / t1 + (t * p1[c]) / t1
        const a2 = ((t2 - t) * p1[c] + (t - t1) * p2[c]) / (t2 - t1)
        const a3 = ((t3 - t) * p2[c] + (t - t2) * p3[c]) / (t3 - t2)
        const b1 = ((t2 - t) * a1 + t * a2) / t2
        const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1)
        out.push(((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1))
      }
    }
  }
  if (out.length < 4)
    return { points: Float64Array.from(out), lengths: new Float64Array(1), headings: Float64Array.of(facing), total: 0 }
  const count = out.length / 2
  const points = Float64Array.from(out)
  const lengths = new Float64Array(count)
  for (let i = 1; i < count; i++) {
    lengths[i] =
      lengths[i - 1]! + Math.hypot(points[i * 2]! - points[i * 2 - 2]!, points[i * 2 + 1]! - points[i * 2 - 1]!)
  }
  const headings = new Float64Array(count)
  let before = facing
  for (let i = 0; i < count; i++) {
    const a = Math.max(0, i - 1)
    const b = Math.min(count - 1, i + 1)
    before = near(before, headingOf(points[b * 2]! - points[a * 2]!, points[b * 2 + 1]! - points[a * 2 + 1]!))
    headings[i] = before
  }
  return { points, lengths, headings, total: lengths[count - 1]! }
}

/** The place `metres` along a path. */
export function alongPath(path: Path, metres: number): Place {
  const { points, lengths, headings } = path
  const count = lengths.length
  if (count < 2) return { x: points[0] ?? 0, z: points[1] ?? 0, heading: headings[0]! }
  const d = clamp(metres, 0, path.total)
  let low = 0
  let high = count - 1
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (lengths[middle]! <= d) low = middle
    else high = middle
  }
  const u = (d - lengths[low]!) / (lengths[high]! - lengths[low]! || 1)
  return {
    x: lerp(points[low * 2]!, points[high * 2]!, u),
    z: lerp(points[low * 2 + 1]!, points[high * 2 + 1]!, u),
    heading: lerp(headings[low]!, headings[high]!, u),
  }
}

/** Share of a way by share of its time: getting going over the share `ramp`, and stopping over as much. */
export function shareOf(x: number, ramp: number): number {
  const whole = 1 - ramp
  if (ramp <= 0) return clamp(x)
  if (x <= 0) return 0
  if (x >= 1) return 1
  if (x < ramp) return (x * x) / (2 * ramp * whole)
  if (x > 1 - ramp) return 1 - ((1 - x) * (1 - x)) / (2 * ramp * whole)
  return (x - ramp / 2) / whole
}

/** The share of the time at which a share of the way is done: `shareOf` the other way round. */
export function whenShare(y: number, ramp: number): number {
  const whole = 1 - ramp
  if (ramp <= 0) return clamp(y)
  if (y <= 0) return 0
  if (y >= 1) return 1
  const edge = ramp / (2 * whole)
  if (y < edge) return Math.sqrt(2 * ramp * whole * y)
  if (y > 1 - edge) return 1 - Math.sqrt(2 * ramp * whole * (1 - y))
  return y * whole + ramp / 2
}

/** How speed changes with the share of the time: 0 at both ends, 1 on the way. */
export const speedShare = (x: number, ramp: number): number =>
  ramp <= 0 ? 1 : x <= 0 || x >= 1 ? 0 : Math.min(1, x / ramp, (1 - x) / ramp)

/** A heading that comes from `from` and follows a path after `metres`. */
export const easedHeading = (from: number, path: number, done: number, metres: number): number =>
  lerp(from, path, smooth(done / metres))
