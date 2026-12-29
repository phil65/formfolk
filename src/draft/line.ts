/** A line through free points: round, as thick as it is told, with round ends. It bends where its points hang on others. */
import { rgb } from '../figure/colors.js'
import { add, cross, dot, length, scaled, sub, unit } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import { type Bones, carriedBy, onOfBase, placed } from './joints.js'
import { type Cut, type Hang, loft, type Ring } from './mesh.js'
import { around, clamp, smooth, valueAt } from './tools.js'
import type { LineForm, LinePoint, On } from './types.js'

/** A round end in rows: each at a share of a quarter turn from its tip. */
export const ROUND = [0.03, 0.14, 0.28, 0.4]
/** So far before a joint and behind it a line goes over from one bone to the next, in shares of the way between points. */
const BEND = 0.2

type Point = Exclude<LinePoint, Vec3>
const isPlace = (point: LinePoint): point is Vec3 => Array.isArray(point)
/** Every point with all that is said of it: what it does not say itself is that of the line. */
const pointsOf = ({ points, base, on }: LineForm): Point[] =>
  points.map((point): Point => {
    const own: Point = isPlace(point) ? { at: point } : point
    if (own.base !== undefined) return own
    return { ...own, ...(base !== undefined && { base }), ...(own.on === undefined && on !== undefined && { on }) }
  })
const onOf = ({ on, base }: Point): On => on ?? onOfBase(base)

/** Whether the second point hangs on the joint that carries that of the first: a knee between two bones. */
const isBend = (a: Point, b: Point): boolean => {
  const [from, to] = [onOf(a), onOf(b)]
  return typeof from === 'string' && typeof to === 'string' && carriedBy(to) === from
}

/** Where a line has rings, in points from its first one: closer together around a joint, thirds where it is a curve. */
export function stepsOf(form: LineForm): number[] {
  const points = pointsOf(form)
  const bends = points.slice(1).map((point, i) => isBend(points[i]!, point))
  return [
    ...bends.flatMap((bend, i) => [
      i,
      ...(bends[i - 1] ? [i + BEND / 2, i + BEND] : []),
      ...(form.straight ? [] : [i + 1 / 3, i + 2 / 3]),
      ...(bend ? [i + 1 - BEND, i + 1 - BEND / 2] : []),
    ]),
    points.length - 1,
  ]
}

/** Where its points are: for the check too. */
export const placesOf = (form: LineForm, bones: Bones): Vec3[] =>
  pointsOf(form).map(({ at = [0, 0, 0], base }) => placed(bones.frame(base), at))

/** A curve through all points that turns slowly at each. */
function curved(places: readonly Vec3[], t: number): Vec3 {
  const i = Math.min(places.length - 2, Math.floor(t))
  const s = t - i
  const near = (n: number) => places[clamp(n, 0, places.length - 1)]!
  const [a, b, c, d] = [near(i - 1), near(i), near(i + 1), near(i + 2)]
  return [0, 1, 2].map((k) => {
    const [p, q, r, u] = [a[k]!, b[k]!, c[k]!, d[k]!]
    return 0.5 * (2 * q + (r - p) * s + (2 * p - 5 * q + 4 * r - u) * s * s + (3 * q - p - 3 * r + u) * s * s * s)
  }) as unknown as Vec3
}
function straight(places: readonly Vec3[], t: number): Vec3 {
  const i = Math.min(places.length - 2, Math.floor(t))
  return add(places[i]!, scaled(sub(places[i + 1]!, places[i]!), t - i))
}

export function lineOn(cut: Cut, form: LineForm, bones: Bones): void {
  const points = pointsOf(form)
  const places = placesOf(form, bones)
  const last = points.length - 1
  const steps = stepsOf(form)
  const at = steps.map((t) => (form.straight ? straight : curved)(places, t))
  /** What a point hangs on, there or a little beside it. */
  const holds = points.map((point) => bones.hang(onOf(point), bones.frame(point.base)))
  const hangAt = (t: number, place: Vec3): Hang => {
    const i = Math.min(last - 1, Math.floor(t))
    const [s, own, next] = [t - i, holds[i]!(place), holds[i + 1]!(place)]
    const shared = (one: Hang, other: Hang, share: number): Hang => [
      ...one.map(([bone, by]) => [bone, by * (1 - share)] as const),
      ...other.map(([bone, by]) => [bone, by * share] as const),
    ]
    if (i > 0 && s < BEND && isBend(points[i - 1]!, points[i]!)) {
      return shared(holds[i - 1]!(place), own, smooth(s, -BEND, BEND))
    }
    return shared(own, next, isBend(points[i]!, points[i + 1]!) ? smooth(s - 1, -BEND, BEND) : smooth(s))
  }

  // The way at each ring, and what lies beside it: carried on from ring to ring, so that nothing twists.
  const ways: Vec3[] = []
  at.forEach((_, i) => {
    const [before, after] = [at[Math.max(0, i - 1)]!, at[Math.min(at.length - 1, i + 1)]!]
    const both = add(unit(sub(at[i]!, before)), unit(sub(after, at[i]!)))
    // Where a line turns right back there is no way in the middle.
    ways.push(length(both) > 1e-3 ? unit(both) : (ways.at(-1) ?? [0, 1, 0]))
  })
  let beside = unit(cross(Math.abs(ways[0]![2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], ways[0]!))
  const rings = at.map((place, i): Ring => {
    const way = ways[i]!
    const flat = sub(beside, scaled(way, dot(beside, way)))
    beside = length(flat) > 1e-3 ? unit(flat) : unit(cross(Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], way))
    const radius = valueAt(form.thick, steps[i]! / last) / 2
    return { at: place, u: scaled(beside, radius), v: scaled(cross(way, beside), radius) }
  })
  /** A round end, from its tip to where the line is full. */
  const end = (i: number, sign: number): Ring[] =>
    ROUND.map((share) => {
      const [c, s] = around(share * 0.5)
      const { at: place, u, v } = rings[i]!
      return { at: add(place, scaled(ways[i]!, sign * c * length(u))), u: scaled(u, s), v: scaled(v, s) }
    })
  const [head, tail] = [end(0, -1), end(at.length - 1, 1).toReversed()]
  const hangs = at.map((place, i) => hangAt(steps[i]!, place))
  loft(cut, [...head, ...rings, ...tail], {
    color: rgb(form.color),
    hang: (_, r) => hangs[clamp(r - head.length, 0, hangs.length - 1)]!,
    segments: form.sides ?? LINE_SIDES,
  })
}
export const LINE_SIDES = 10
