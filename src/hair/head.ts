import type { BodyFacts, Part, Vec3 } from '../figure/types.js'
import { LIMBS } from '../model/names.js'
import { meet } from './ray.js'
import { type Wall, wallOf } from './wall.js'

const RAD = Math.PI / 180
/** The lowest the hairline goes at the nape, in degrees from the middle of the head. */
const STEEPEST = -60
/** Degrees a cell of the grid spans that the head's triangles are sorted into. */
const CELL = 6
const COLUMNS = 360 / CELL
const ROWS = 180 / CELL

/**
 * A head as hair sees it: a middle, and around it the skull as a distance for every direction. Directions are two
 * angles in degrees: `az` around (0 the front, 90 the person's left, ±180 the back) and `el` upwards (90 the crown).
 */
export interface Head {
  centre: Vec3
  /** How much larger than natural the style made the head: lengths of hair follow it. */
  size: number
  /** Metres from the centre to the skull, without the ears; `withEars` takes whichever is further. */
  skull(az: number, el: number, withEars?: boolean): number
  /** The place `lift` metres over the skull in a direction. */
  at(az: number, el: number, lift?: number, withEars?: boolean): Vec3
  /** The direction of a place, and its distance from the centre. */
  toward(point: Vec3): { az: number; el: number; r: number }
  /** Where the hair ends, as `el` for every `az`: forehead, temples, around the ears, the nape. */
  hairline(az: number): number
  /** The bare body below the head, for hair that hangs: metres from the upright line through the head's middle. */
  wall: Wall
  /** The same with the clothes on it, for hair that lies on the back. */
  worn: Wall
  /** Heights to hang hair by, in metres over the floor. */
  levels: { crown: number; brow: number; earTop: number; earBottom: number; chin: number; neck: number; chest: number }
  /** The ears as directions: `front` and `back` in `az`, `top` and `bottom` in `el`, for the left ear. */
  ears: { front: number; back: number; top: number; bottom: number }
}

export const direction = (az: number, el: number): Vec3 => [
  Math.cos(el * RAD) * Math.sin(az * RAD),
  Math.sin(el * RAD),
  Math.cos(el * RAD) * Math.cos(az * RAD),
]

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

interface Rays {
  hit(az: number, el: number, withEars: boolean): number
}

/** The head's and the neck's triangles, sorted by direction so that a ray asks few of them. */
function raysOf(facts: BodyFacts, centre: Vec3): Rays {
  const { positions, index, limb, groups } = facts
  const head = LIMBS.indexOf('head')
  const neck = LIMBS.indexOf('neck')
  // What lies inside the head is no skull.
  const inside = (v: number) => groups.mouth_sock[v] === 1 || groups.eye_sockets[v] === 1
  const cells: number[][] = Array.from({ length: COLUMNS * ROWS }, () => [])
  const angles = (v: number): [number, number] => {
    const x = positions[v * 3]! - centre[0]
    const y = positions[v * 3 + 1]! - centre[1]
    const z = positions[v * 3 + 2]! - centre[2]
    return [Math.atan2(x, z) / RAD, Math.atan2(y, Math.hypot(x, z)) / RAD]
  }
  for (let t = 0; t < index.length; t += 3) {
    const corners = [index[t]!, index[t + 1]!, index[t + 2]!]
    if (!corners.every((v) => limb[v] === head || limb[v] === neck) || corners.some(inside)) continue
    const [a, b, c] = corners.map(angles) as [[number, number], [number, number], [number, number]]
    let az = [a[0], b[0], c[0]]
    // A triangle across the back's seam is counted from 0 to 360.
    if (Math.max(...az) - Math.min(...az) > 180) az = az.map((x) => (x < 0 ? x + 360 : x))
    const lowEl = Math.min(a[1], b[1], c[1])
    const highEl = Math.max(a[1], b[1], c[1])
    // Near a pole a triangle may lie around it: every column asks it.
    const around = highEl > 90 - 2 * CELL || lowEl < -90 + 2 * CELL
    const from = around ? 0 : Math.floor((Math.min(...az) + 180) / CELL) - 1
    const to = around ? COLUMNS - 1 : Math.floor((Math.max(...az) + 180) / CELL) + 1
    const low = Math.max(0, Math.floor((lowEl + 90) / CELL) - 1)
    const high = Math.min(ROWS - 1, Math.floor((highEl + 90) / CELL) + 1)
    for (let row = low; row <= high; row++) {
      for (let column = from; column <= to; column++) {
        cells[row * COLUMNS + (((column % COLUMNS) + COLUMNS) % COLUMNS)]!.push(t)
      }
    }
  }
  const isEar = (t: number) =>
    groups.ears[index[t]!] === 1 || groups.ears[index[t + 1]!] === 1 || groups.ears[index[t + 2]!] === 1
  return {
    hit(az, el, withEars) {
      const [dx, dy, dz] = direction(az, el)
      const column = Math.floor(((((az + 180) % 360) + 360) % 360) / CELL) % COLUMNS
      const row = Math.min(ROWS - 1, Math.max(0, Math.floor((el + 90) / CELL)))
      let near = Number.NaN
      for (const t of cells[row * COLUMNS + column]!) {
        if (!withEars && isEar(t)) continue
        const distance = meet(positions, index, t, centre[0], centre[1], centre[2], dx, dy, dz)
        if (distance < near || Number.isNaN(near)) near = distance
      }
      return near
    },
  }
}

/** A curve through points `[az, el]` with `az` rising: level at each point, smooth between them. */
function through(points: readonly (readonly [number, number])[]): (az: number) => number {
  return (az) => {
    if (az <= points[0]![0]) return points[0]![1]
    for (let i = 1; i < points.length; i++) {
      const [x1, y1] = points[i]!
      if (az > x1) continue
      const [x0, y0] = points[i - 1]!
      return y0 + (y1 - y0) * smooth((az - x0) / (x1 - x0))
    }
    return points.at(-1)![1]
  }
}

const HEADS = new WeakMap<BodyFacts, Head>()

/** The head of a body. Measured once a body: every style, and whoever else asks, has the same one. */
export function headOf(facts: BodyFacts): Head {
  let head = HEADS.get(facts)
  if (!head) HEADS.set(facts, (head = measured(facts)))
  return head
}

/** Metres under the chest's joint that the longest hair ends. */
export const LONGEST = 0.32

/** The lowest height that a wall is asked for: under the hips, and under the longest hair on somebody small. */
function lowestOf(facts: BodyFacts): number {
  const height = (name: string) => facts.skeleton.joints.find((joint) => joint.name === name)!.rest[1]
  return Math.min(height('hips') - 0.1, height('spine_3') - LONGEST - 0.03)
}

/** The same head over a body that wears these parts. */
export function dressed(facts: BodyFacts, head: Head, parts: readonly Part[]): Head {
  if (!parts.length) return head
  let worn: Wall | undefined
  const [x, , z] = head.centre
  return { ...head, worn: (az, y) => (worn ??= wallOf(facts, parts, x, z, lowestOf(facts)))(az, y) }
}

function measured(facts: BodyFacts): Head {
  const { landmarks, skeleton, groups, scale } = facts
  const mark = (name: string): Vec3 => landmarks[name]!
  const joint = (name: string): Vec3 => skeleton.joints.find((j) => j.name === name)!.rest
  let size = 0
  let count = 0
  for (let v = 0; v < scale.length; v++) {
    if (!groups.scalp[v]) continue
    size += scale[v]!
    count++
  }
  size /= count || 1
  const crown = mark('crown')
  const earTop = (mark('ear_left_top')[1] + mark('ear_right_top')[1]) / 2
  const earBottom = (mark('ear_left_bottom')[1] + mark('ear_right_bottom')[1]) / 2
  // The middle of the skull: between the ears, a little above them, halfway from the forehead to the back.
  const centre: Vec3 = [
    (mark('ear_left_out')[0] + mark('ear_right_out')[0]) / 2,
    earTop + 0.3 * (crown[1] - earTop),
    (mark('hairline')[2] + mark('occiput')[2]) / 2,
  ]
  const rays = raysOf(facts, centre)
  let wall: Wall | undefined
  const toward = (point: Vec3) => {
    const x = point[0] - centre[0]
    const y = point[1] - centre[1]
    const z = point[2] - centre[2]
    return { az: Math.atan2(x, z) / RAD, el: Math.atan2(y, Math.hypot(x, z)) / RAD, r: Math.hypot(x, y, z) }
  }
  const usual = toward(crown).r
  const skull = (az: number, el: number, withEars = false): number => {
    const hit = rays.hit(az, el, withEars)
    if (!Number.isNaN(hit)) return hit
    // A hole (where an ear was taken off, or below the neck): the mean of what is around it.
    let sum = 0
    let found = 0
    for (const [da, de] of [
      [-8, 0],
      [8, 0],
      [0, 8],
      [0, -8],
      [-16, 0],
      [16, 0],
      [0, 16],
    ] as const) {
      const near = rays.hit(az + da, Math.min(89, el + de), false)
      if (Number.isNaN(near)) continue
      sum += near
      found++
    }
    return found ? sum / found : usual
  }
  const at = (az: number, el: number, lift = 0, withEars = false): Vec3 => {
    const [x, y, z] = direction(az, el)
    const r = skull(az, el, withEars) + lift
    return [centre[0] + x * r, centre[1] + y * r, centre[2] + z * r]
  }
  /** The `el` at which the skull is at a height, in a direction around: halved until it is found. */
  const elAt = (az: number, y: number): number => {
    let low = -75
    let high = 60
    for (let pass = 0; pass < 12; pass++) {
      const el = (low + high) / 2
      if (centre[1] + Math.sin(el * RAD) * skull(az, el) < y) low = el
      else high = el
    }
    return (low + high) / 2
  }
  const top = toward(mark('ear_left_top'))
  const bottom = toward(mark('ear_left_bottom'))
  const ears = { front: bottom.az - 4, back: top.az + 16, top: top.el + 5, bottom: bottom.el }
  const front = toward(mark('hairline')).el + 5
  const sideburn = elAt(ears.front - 8, earTop - 0.45 * (earTop - earBottom))
  const beside = through([
    [0, front],
    [0.45 * ears.front, front - 3],
    [0.7 * ears.front, front - 16],
    [ears.front - 9, sideburn],
    [ears.front - 2, sideburn],
    [ears.front + 5, ears.top],
    [ears.back - 6, ears.top],
  ])
  // Behind the ear the hairline is a height, not an angle: it falls from over the ear to the nape and runs level.
  const behind = ears.back - 6
  const over = centre[1] + Math.sin(ears.top * RAD) * skull(behind, ears.top)
  const nape = earBottom - 0.022 * size
  const known = new Map<number, number>()
  const found = new Map<number, number>()
  const back = (wide: number): number => {
    const at = wide > 180 ? 360 - wide : wide
    let el = found.get(at)
    if (el === undefined) {
      // Lower than this, lines from the middle of the head run along the neck and find it anywhere.
      el = Math.max(STEEPEST, elAt(at, over + (nape - over) * smooth((at - behind) / 34)))
      found.set(at, el)
    }
    return el
  }
  const hairline = (az: number): number => {
    const wide = Math.round(Math.abs(((((az + 180) % 360) + 360) % 360) - 180) * 2) / 2
    let el = known.get(wide)
    if (el === undefined) {
      // Where neck and shoulders stand out, single directions find the height far too low: the middle of seven
      // neighbours leaves such spikes out.
      const near = [-9, -6, -3, 0, 3, 6, 9].map((off) => back(Math.max(behind, wide + off))).sort((a, b) => a - b)
      el = wide <= behind ? beside(wide) : near[3]!
      known.set(wide, el)
    }
    return el
  }
  const bare: Wall = (az, y) => (wall ??= wallOf(facts, [], centre[0], centre[2], lowestOf(facts)))(az, y)
  return {
    centre,
    size,
    skull,
    at,
    toward,
    wall: bare,
    worn: bare,
    hairline,
    levels: {
      crown: crown[1],
      brow: (mark('f19')[1] + mark('f24')[1]) / 2,
      earTop,
      earBottom,
      chin: mark('f8')[1],
      neck: joint('neck')[1],
      chest: joint('spine_3')[1],
    },
    ears,
  }
}
