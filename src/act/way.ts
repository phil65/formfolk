import { clamp, headingOf, lerp, near, RAD, smooth } from './math.js'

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

/** How much a path bends where it bends most, over a metre of it or what there is: radians a metre. */
export function bendOf(path: Path): number {
  if (!(path.total > 1e-9)) return 0
  const parts = Math.ceil(path.total / 0.25)
  const bends = Array.from({ length: parts + 1 }, (_, i) => {
    const metres = (path.total * i) / parts
    const [low, high] = [Math.max(0, metres - 0.5), Math.min(path.total, metres + 0.5)]
    return (Math.abs(alongPath(path, high).heading - alongPath(path, low).heading) * RAD) / (high - low)
  })
  return Math.max(...bends)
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

/** How somebody gets going and stops on a way: seconds to full speed, seconds down from it, and all of them. */
export interface Pace {
  total: number
  /** Metres a second between the two. */
  speed: number
  up: number
  down: number
  seconds: number
}

/** Metres done after a share of the time of getting going, for one second of it at 1 m/s: the speed comes up without a kick. */
const gone = (u: number): number => u * u * u * (1 - u / 2)

/** The pace over `total` metres: a way too short for full speed gets as fast as it can, one of a step still takes `least` seconds. */
export function paceOver(total: number, speed: number, up: number, down: number, least: number): Pace {
  if (!(total > 0)) return { total: 0, speed: 0, up: 0, down: 0, seconds: 0 }
  const both = (up + down) / 2
  const share = Math.min(1, Math.sqrt(total / (speed * both)))
  if (share === 1) return { total, speed, up, down, seconds: total / speed + both }
  const slower = Math.max(1, least / (share * (up + down)))
  const [rise, fall] = [up * share * slower, down * share * slower]
  return { total, speed: (2 * total) / (rise + fall), up: rise, down: fall, seconds: rise + fall }
}

/** Metres done `t` seconds after they set off. */
export function doneIn({ total, speed, up, down, seconds }: Pace, t: number): number {
  if (t <= 0) return 0
  if (t >= seconds) return total
  if (t < up) return speed * up * gone(t / up)
  if (t > seconds - down) return total - speed * down * gone((seconds - t) / down)
  return speed * (t - up / 2)
}

/** The second at which so many metres are done: `doneIn` the other way round. */
export function whenDone(pace: Pace, metres: number): number {
  let [low, high] = [0, pace.seconds]
  if (metres <= 0) return low
  if (metres >= pace.total) return high
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2
    if (doneIn(pace, middle) < metres) low = middle
    else high = middle
  }
  return high
}

/** Metres a second at a second, and how fast that changes. */
export function speedIn({ speed, up, down, seconds }: Pace, t: number): { speed: number; push: number } {
  if (t <= 0 || t >= seconds) return { speed: 0, push: 0 }
  const slope = (u: number) => 6 * u * (1 - u)
  if (t < up) return { speed: speed * smooth(t / up), push: (speed * slope(t / up)) / up }
  const left = (seconds - t) / down
  if (left < 1) return { speed: speed * smooth(left), push: (-speed * slope(left)) / down }
  return { speed, push: 0 }
}

/** A heading that comes from `from` and follows a path after `metres`. */
export const easedHeading = (from: number, path: number, done: number, metres: number): number =>
  lerp(from, path, smooth(done / metres))
