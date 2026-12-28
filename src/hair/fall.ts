import type { Vec3 } from '../figure/types.js'
import type { Head } from './head.js'
import type { Lock } from './lock.js'
import type { Wall } from './wall.js'

const RAD = Math.PI / 180

/** How hair hangs once it has left the head. */
export interface Fall {
  /** Below this `el` (for its `az`) it leaves the head. */
  below(az: number): number
  /** The height over the floor at which it ends. */
  until: number
  /** Metres from one point to the next. */
  step: number
  /** Where around the body the lock is at a height, for the direction in which it left the head. */
  around(az: number, y: number): number
  /** Its distance from the upright line through the head at a height, as a share of the distance it left with. */
  out(y: number): number
  /** What it lies on: the bare body, or what is worn over it. */
  on: Wall
  /** Metres it stays off that. */
  clear: number
}

/** Metres hair may go outwards, and come back in, for a metre it falls: no kinks over an ear or a shoulder. */
const OUTWARDS = 0.9
const INWARDS = 0.45

/**
 * Lets a lock hang from its last point. It falls straight (at the distance `fall.out` says), and where the body is
 * in the way it lies on it: the body is a distance for each height and direction (`fall.on`), so nothing is pushed
 * about and every lock comes to rest the same way.
 */
export function hang(head: Head, lock: Lock, fall: Fall, thick: number): void {
  const [cx, , cz] = head.centre
  const from = lock.points.at(-1)!
  const az0 = Math.atan2(from[0] - cx, from[2] - cz) / RAD
  const r0 = Math.hypot(from[0] - cx, from[2] - cz)
  const heights: number[] = []
  for (let y = from[1] - fall.step; y > fall.until - 0.5 * fall.step; y -= fall.step) heights.push(y)
  if (!heights.length) return
  const around = heights.map((y) => fall.around(az0, y))
  // A lock is wider than a line and its points are a step apart: what stands out beside or between them (an ear)
  // is in its way too.
  const least = heights.map((y, i) => {
    let far = 0
    for (const turn of [-5, 0, 5]) {
      for (const up of [-0.4, 0, 0.4]) far = Math.max(far, fall.on(around[i]! + turn, y + up * fall.step))
    }
    return far + fall.clear + thick
  })
  const r = heights.map((y, i) => Math.max(r0 * fall.out(y), least[i]!))
  // Before something that stands out the hair is already on its way out, and after it it comes back slowly.
  for (let i = r.length - 2; i >= 0; i--) r[i] = Math.max(r[i]!, r[i + 1]! - OUTWARDS * fall.step)
  for (let i = 1; i < r.length; i++) r[i] = Math.max(r[i]!, r[i - 1]! - INWARDS * fall.step)
  for (let pass = 0; pass < 2; pass++) {
    const now = r.slice()
    for (let i = 0; i < r.length; i++) {
      const mean = ((now[i - 1] ?? r0) + 2 * now[i]! + (now[i + 1] ?? now[i]!)) / 4
      r[i] = Math.max(mean, least[i]!)
    }
  }
  // The last points on the head move out too, if the hair below them has to: over an ear.
  let need = r[0]! - OUTWARDS * fall.step
  for (let i = lock.points.length - 1; i > 0 && need > 0; i--, need -= OUTWARDS * fall.step) {
    const at = lock.points[i]!
    const now = Math.hypot(at[0] - cx, at[2] - cz)
    if (now >= need) break
    lock.points[i] = [cx + ((at[0] - cx) * need) / now, at[1], cz + ((at[2] - cz) * need) / now]
  }
  lock.loose = lock.points.length
  heights.forEach((y, i) => {
    const way: Vec3 = [Math.sin(around[i]! * RAD), 0, Math.cos(around[i]! * RAD)]
    lock.points.push([cx + way[0] * r[i]!, y, cz + way[2] * r[i]!])
    lock.out.push(way)
  })
}
