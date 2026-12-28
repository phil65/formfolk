import { add, sub, times, turned } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import type { Gait, GaitShape, MannerShape } from './gaits.js'
import { clamp, forward, leftward, lerp, near, pitch, smooth, span, yaw } from './math.js'
import type { Leg, Rig, Side } from './rig.js'
import { alongPath, type Path, pathThrough, type Place, shareOf, speedShare, whenShare } from './way.js'

/** Where a foot stands: its ankle, and where its toes point in degrees. */
export interface Print {
  ankle: Vec3
  yaw: number
}

/** One step of one foot: the seconds its heel leaves the floor, its toes leave it, its heel lands, it stands again. */
export interface Swing {
  times: readonly [number, number, number, number]
  from: Print
  to: Print
  /** Degrees the foot is tipped at the toes' push, and when the heel lands. */
  off: number
  strike: number
  /** Metres the ankle is lifted on the way. */
  lift: number
}

/** A foot at one second. */
export interface FootNow {
  ankle: Vec3
  yaw: number
  /** Degrees, positive: heel up. */
  pitch: number
  /** How much weight is on it, 0 to 1, and how far it is off the floor, 0 to 1. */
  load: number
  air: number
}

export type Ground = (x: number, z: number) => number

export interface WayMove {
  kind: 'way'
  from: number
  to: number
  start: Place
  end: Place
  path: Path
  ramp: number
  /** Metres a second on the way, between getting going and stopping. */
  pace: number
  gait: GaitShape
  gaitName: Gait
  /** Metres of one step. */
  step: number
}

export interface TurnMove {
  kind: 'turn'
  from: number
  to: number
  start: Place
  end: Place
}

export type Move = WayMove | TurnMove

/** Where a move has somebody at a second, how fast, and how many metres of it are done. */
export function placeIn(move: Move, t: number): Place & { speed: number; done: number } {
  const x = span(t, move.from, move.to)
  if (move.kind === 'turn') {
    const heading = lerp(move.start.heading, move.end.heading, (1 - Math.cos(Math.PI * x)) / 2)
    return { x: move.start.x, z: move.start.z, heading, speed: 0, done: 0 }
  }
  const { path, ramp, start } = move
  const done = path.total * shareOf(x, ramp)
  const at = alongPath(path, done)
  // The body comes round from where it faced over the first half metre.
  const heading = lerp(start.heading, at.heading, smooth(done / Math.min(0.5, path.total)))
  return { x: at.x, z: at.z, heading, speed: move.pace * speedShare(x, ramp), done }
}

/** The ankle of a foot that stands `out` metres to the left of a place: as far behind it as at rest. */
function ankleAt(rig: Rig, leg: Leg, place: Place, out: number, ground: Ground): Vec3 {
  const [lx, , lz] = leftward(place.heading)
  const [fx, , fz] = forward(place.heading)
  const back = rig.rest[leg.foot]![2]
  const x = place.x + lx * out + fx * back
  const z = place.z + lz * out + fz * back
  return [x, ground(x, z) + leg.ankle, z]
}

/** Both feet side by side at a place. */
export function standing(rig: Rig, place: Place, ground: Ground, width: number): Record<Side, Print> {
  const print = (leg: Leg, out: number): Print => ({ ankle: ankleAt(rig, leg, place, out, ground), yaw: place.heading })
  return { left: print(rig.legs.left, width), right: print(rig.legs.right, -width) }
}

/** Metres between the ankles' middle and each ankle when somebody stands. */
export const standWidth = (rig: Rig): number => Math.abs(rig.rest[rig.legs.left.hip]![0]) * 0.95

const other = (side: Side): Side => (side === 'left' ? 'right' : 'left')

export interface Planned<M extends Move> {
  move: M
  swings: Record<Side, Swing[]>
  prints: Record<Side, Print>
}

export interface WayOrder {
  from: number
  /** x and z of where to go, the points on the way first. */
  through: readonly (readonly [number, number])[]
  gait: Gait
  shape: GaitShape
  manner: MannerShape
  speed?: number
  ground: Ground
}

/** A way and the steps along it. */
export function planWay(rig: Rig, start: Place, prints: Record<Side, Print>, order: WayOrder): Planned<WayMove> {
  const { shape, manner, ground, from } = order
  const path = pathThrough([[start.x, start.z], ...order.through], start.heading)
  const total = path.total
  const inseam = rig.figure.measures.inseam
  const usual = 1.25 * Math.sqrt(inseam / 0.8)
  const wanted = order.speed ?? usual * shape.speed * manner.speed
  const stride = inseam * (0.55 + 0.33 * (wanted / usual)) * manner.step
  const count = Math.max(1, Math.round(total / stride))
  const step = total / count
  const ramp = Math.min(0.45, (0.1 + 0.35 * rig.scale * (wanted / usual) ** 1.2) / total)
  // Even a short way takes the time its steps take.
  const seconds = Math.max(total / wanted / (1 - ramp), (count + 1) * 0.36)
  const pace = total / seconds / (1 - ramp)
  const when = (metres: number) => from + seconds * whenShare(clamp(metres / total), ramp)
  const end: Place = { ...alongPath(path, total), heading: path.headings.at(-1)! }
  const wide = standWidth(rig)
  const narrow = Math.min(wide, shape.width * rig.scale)

  const printAt = (side: Side, metres: number, last: boolean): Print => {
    const at = alongPath(path, metres)
    const heading = last ? end.heading : lerp(start.heading, at.heading, smooth(metres / Math.min(0.5, total)))
    const out = (side === 'left' ? 1 : -1) * (last ? wide : narrow)
    return { ankle: ankleAt(rig, rig.legs[side], { x: at.x, z: at.z, heading }, out, ground), yaw: heading }
  }

  // The foot that is behind goes first; of two side by side, the one on the side the way bends to.
  const ahead = alongPath(path, Math.min(step, total))
  const along = (print: Print) =>
    (print.ankle[0] - start.x) * (ahead.x - start.x) + (print.ankle[2] - start.z) * (ahead.z - start.z)
  const lead = along(prints.left) - along(prints.right)
  const bend = near(0, ahead.heading - start.heading)
  let side: Side = Math.abs(lead) > 0.02 * step ? (lead < 0 ? 'left' : 'right') : bend > 4 ? 'left' : 'right'

  const swings: Record<Side, Swing[]> = { left: [], right: [] }
  const now = { ...prints }
  const [heelOff, toesOff, strike, flat] = shape.phases
  for (let k = 1; k <= count + 1; k++) {
    const closing = k > count
    const metres = Math.min(k, count) * step
    const to = printAt(side, metres, k >= count)
    const base = closing ? metres + step : metres
    const s0 = Math.max(0, base + heelOff * step)
    const s1 = Math.max(s0 + 0.08 * step, base + toesOff * step)
    const s2 = closing ? total - 0.05 * step : Math.max(s1 + 0.1 * step, metres + strike * step)
    const s3 = closing ? total : metres + flat * step
    const t = [when(s0), when(s1), when(s2), when(s3)] as [number, number, number, number]
    for (let i = 1; i < 4; i++) t[i] = Math.max(t[i]!, t[i - 1]! + 0.02)
    const far = clamp(Math.hypot(to.ankle[0] - now[side].ankle[0], to.ankle[2] - now[side].ankle[2]) / (1.2 * stride))
    swings[side].push({
      ...{ times: t, from: now[side], to },
      off: shape.off * Math.max(0.3, far),
      strike: shape.strike * Math.max(0.3, far),
      lift: shape.lift * rig.scale * manner.lift * (0.6 + 0.4 * far),
    })
    now[side] = to
    side = other(side)
  }
  const to = Math.max(from + seconds, swings.left.at(-1)?.times[3] ?? 0, swings.right.at(-1)?.times[3] ?? 0)
  const move: WayMove = { kind: 'way', from, to, start, end, path, ramp, pace, gait: shape, gaitName: order.gait, step }
  return { move, swings, prints: now }
}

/** A turn on the spot, with steps when it is more than a glance. */
export function planTurn(
  rig: Rig,
  start: Place,
  prints: Record<Side, Print>,
  order: { from: number; heading: number; seconds?: number; ground: Ground },
): Planned<TurnMove> {
  const by = order.heading - start.heading
  const seconds = order.seconds ?? 0.45 + Math.abs(by) / 140
  const end: Place = { ...start, heading: order.heading }
  const swings: Record<Side, Swing[]> = { left: [], right: [] }
  const now = { ...prints }
  if (Math.abs(by) >= 12) {
    const chunks = Math.ceil(Math.abs(by) / 75)
    const slot = seconds / (2 * chunks)
    let side: Side = by > 0 ? 'left' : 'right'
    for (let i = 0; i < 2 * chunks; i++) {
      const heading = start.heading + (by * Math.ceil((i + 1) / 2)) / chunks
      const to = standing(rig, { ...start, heading }, order.ground, standWidth(rig))[side]
      const t0 = order.from + i * slot
      swings[side].push({
        times: [t0, t0 + 0.22 * slot, t0 + 0.82 * slot, t0 + slot],
        ...{ from: now[side], to, off: 14, strike: 0, lift: 0.035 * rig.scale },
      })
      now[side] = to
      side = other(side)
    }
  }
  return { move: { kind: 'turn', from: order.from, to: order.from + seconds, start, end }, swings, prints: now }
}

const tipped = (heading: number, degrees: number, v: Vec3): Vec3 => turned(times(yaw(heading), pitch(degrees)), v)

/** The ankle of a foot that is tipped by `degrees` about a point of its sole that stays where the print has it. */
function pivoted(print: Print, from: Vec3, degrees: number): Vec3 {
  const fixed = add(print.ankle, tipped(print.yaw, 0, from))
  return sub(fixed, tipped(print.yaw, degrees, from))
}

/** Where a foot is at a second: standing on its last print, or on its way to the next. */
export function footAt(leg: Leg, swings: readonly Swing[], first: Print, t: number): FootNow {
  let swing: Swing | undefined
  for (let i = swings.length - 1; i >= 0; i--) {
    if (swings[i]!.times[0] <= t) {
      swing = swings[i]
      break
    }
  }
  if (!swing) return { ankle: first.ankle, yaw: first.yaw, pitch: 0, load: 1, air: 0 }
  const [t0, t1, t2, t3] = swing.times
  const { from, to } = swing
  if (t >= t3) return { ankle: to.ankle, yaw: to.yaw, pitch: 0, load: 1, air: 0 }
  if (t < t1) {
    // The heel comes up over the toes, which stay.
    const u = smooth((t - t0) / (t1 - t0))
    return {
      ankle: pivoted(from, leg.toeFrom, swing.off * u),
      yaw: from.yaw,
      pitch: swing.off * u,
      load: 1 - 0.7 * u,
      air: 0,
    }
  }
  if (t >= t2) {
    // The heel is down, the sole follows.
    const u = smooth((t - t2) / (t3 - t2))
    const degrees = -swing.strike * (1 - u)
    return { ankle: pivoted(to, leg.heelFrom, degrees), yaw: to.yaw, pitch: degrees, load: 0.3 + 0.7 * u, air: 0 }
  }
  const w = (t - t1) / (t2 - t1)
  const a = pivoted(from, leg.toeFrom, swing.off)
  const b = pivoted(to, leg.heelFrom, -swing.strike)
  // Fast in the middle of the way, and highest early: the knee folds first.
  const e = 0.35 * w + 0.65 * smooth(w)
  const up = swing.lift * Math.sin(Math.PI * w ** 0.8)
  return {
    ankle: [lerp(a[0], b[0], e), lerp(a[1], b[1], e) + up, lerp(a[2], b[2], e)],
    yaw: lerp(from.yaw, near(from.yaw, to.yaw), smooth(w)),
    pitch: lerp(swing.off, -swing.strike, smooth(w * 1.15)),
    load: 0.3 * (1 - Math.sin(Math.PI * w)),
    air: Math.sin(Math.PI * w),
  }
}
