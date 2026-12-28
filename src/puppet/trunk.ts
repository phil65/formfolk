/** The trunk and what is worn on it: one bell with a layer for each garment, each a little further out. */
import { mix, rgb, type Rgb } from '../figure/colors.js'
import type { Vec3 } from '../figure/types.js'
import type { Garment, Top } from '../person/types.js'
import { USUAL } from '../person/shapes.js'
import type { Bones } from './joints.js'
import { clamp, Cut, disc, type Hang, lerp, loft, onRing, patch, type Ring, smooth, strip } from './mesh.js'
import type { Sizes } from './sizes.js'

const SQUARE = 0.05
export const darker = (color: Rgb, by: number): Rgb => mix(color, [20, 14, 18], by)

/** The bell of the trunk, `out` metres wider all around. */
export function ringAt(s: Sizes, y: number, out: number): Ring {
  const { wide, shoulder, waist, hip } = s
  const chest = lerp(waist, shoulder, 0.55)
  const width =
    y > chest
      ? lerp(wide.chest, wide.shoulder, smooth(y, chest, shoulder))
      : y > waist
        ? lerp(wide.waist, wide.chest, smooth(y, waist, chest))
        : lerp(wide.hip, wide.waist, smooth(y, hip, waist))
  // The shoulders are round, and the crotch closes under the hips.
  const above = clamp((y - (shoulder - 0.05 * s.height)) / (0.05 * s.height))
  const below = clamp((hip - y) / (hip - s.crotch))
  const round = Math.sqrt(1 - 0.75 * above * above) * Math.sqrt(1 - 0.8 * below * below)
  const x = (width + out) * round
  return { at: [0, y, 0], u: [x, 0, 0], v: [0, 0, (width * s.deep + out) * round], square: SQUARE }
}

/** Heights from the shoulders down to an end, closer together where the outline is round. */
function heights(s: Sizes, low: number): number[] {
  const high = s.shoulder
  return [0, 0.03, 0.07, 0.14, 0.24, 0.36, 0.48, 0.6, 0.72, 0.84, 0.93, 1].map((t) => lerp(high, low, t))
}

/** A place on the front of the trunk (or its back) at a height, as seen from there. */
function onFront(s: Sizes, x: number, y: number, out: number, over: number): Vec3 {
  const ring = ringAt(s, y, out + over)
  let share = 0.25
  for (let i = 0; i < 12; i++) share = clamp(share + (onRing(ring, share)[0] - x) / (6 * ring.u[0]), 0.02, 0.48)
  return onRing(ring, share)
}

/** How far the hem of a top is down: 0 at the ribs, 0.5 at the hips, 1 at the middle of the thighs. */
export function hemOf(s: Sizes, length: number): number {
  const ribs = lerp(s.waist, s.shoulder, 0.3)
  const thigh = lerp(s.hip, (s.hip + s.ankle) / 2, 0.7)
  return length < 0.5 ? lerp(ribs, s.hip, length * 2) : lerp(s.hip, thigh, length * 2 - 1)
}

/** The bare trunk, or what trousers make of it below the waist. */
export function trunkOn(cut: Cut, bones: Bones, from: number, color: Rgb, out: number): void {
  const s = bones.sizes
  const rings = heights(s, s.crotch)
    .filter((y) => y < from - 0.005)
    .map((y) => ringAt(s, y, out))
  loft(cut, [ringAt(s, from, out), ...rings], {
    ...{ color, hang: ([, y]) => bones.trunk(y), segments: 28, start: true, end: true },
  })
}

/** A sheet around the trunk that may be open in front, with an edge as thick as felt. */
function wrapped(cut: Cut, bones: Bones, rows: number[], out: (y: number) => number, gap: number, color: Rgb): void {
  const s = bones.sizes
  const thick = 0.012 * s.height
  const columns = 36
  const place = (u: number, v: number, over: number): Vec3 => {
    const at = v * (rows.length - 1)
    const r = Math.min(rows.length - 2, Math.floor(at))
    const y = lerp(rows[r]!, rows[r + 1]!, at - r)
    // From the front edge on their right around the back to the one on their left; closed ones meet behind.
    const open = gap === 0 ? 0 : 0.5 * gap * (0.55 + 0.45 * v)
    const start = gap === 0 ? -0.25 : 0.25 + open
    const share = start + ((u + 1) / 2) * (1 - 2 * open)
    return onRing(belowHips(s, y, out(y) + over), share)
  }
  const flat = strip(columns, rows.length - 1)
  const even = flat.points.map(([, v], i) => [-1 + (2 * (i % (columns + 1))) / columns, v] as const)
  // `u` runs counter-clockwise seen from above: seen from outside that is to the left.
  patch(cut, { ...flat, points: even }, (u, v, over) => place(-u, v, over), {
    ...{ color, hang: (at: Vec3) => bones.cloth(at), over: 0, down: -thick },
  })
}

/** Below the hips cloth does not close with the trunk but hangs as wide as the hips are. */
function belowHips(s: Sizes, y: number, out: number): Ring {
  const ring = ringAt(s, Math.max(y, s.hip), out)
  return { ...ring, at: [0, y, 0] }
}

export function topOn(cut: Cut, bones: Bones, top: Top, layer: number): void {
  const s = bones.sizes
  const usual = USUAL[top.kind]
  const color = rgb(top.color ?? usual.color)
  const fit = top.fit ?? USUAL.fit
  const low = hemOf(s, top.length ?? usual.length)
  const base = layerOut(s, layer)
  /** Loose cloth stands off more towards its hem. */
  const out = (y: number) => base + (0.002 + 0.022 * fit) * s.height * smooth(s.shoulder - y, 0, s.shoulder - low)
  const open = top.kind === 'jacket' && top.open === true
  wrapped(cut, bones, heights(s, low), out, open ? 0.13 : 0, color)
  if (!open) {
    // The band at the hem, darker, as if cut from another sheet.
    const band = 0.018 * s.height
    if (top.kind !== 'shirt') {
      wrapped(cut, bones, [low + band, low], (y) => out(y) + 0.003 * s.height, 0, darker(color, 0.16))
    }
  }
  neckOn(cut, bones, top, color, out, open)
  if (top.kind === 'jacket' && !open) buttonsOn(cut, bones, out, low, darker(color, 0.45))
}

export const layerOut = (s: Sizes, layer: number): number => (0.003 + 0.007 * layer) * s.height

/** Collars, a roll or a band at the neck, laid on the front of the top. */
function neckOn(cut: Cut, bones: Bones, top: Top, color: Rgb, out: (y: number) => number, open: boolean): void {
  const s = bones.sizes
  const neck = top.neck ?? USUAL[top.kind].neck
  const h = s.height
  const hang = (at: Vec3): Hang => bones.trunk(at[1])
  const high = s.shoulder - 0.012 * h
  if (neck === 'roll' || neck === 'crew') {
    const roll = neck === 'roll'
    const [tall, wide] = roll ? [0.045 * h, 0.082 * h] : [0.014 * h, 0.082 * h]
    const y = high - (roll ? 0.012 : 0.006) * h
    const rings = [0, 0.2, 0.5, 0.8, 1].map((t): Ring => {
      const bulge = wide * (0.9 + 0.4 * t * (1 - t)) + out(s.shoulder)
      return { at: [0, y + tall * (t - 0.3), 0], u: [bulge, 0, 0], v: [0, 0, bulge * 0.86] }
    })
    loft(cut, rings, { color: darker(color, roll ? 0.08 : 0.16), hang, segments: 24, start: true, end: true })
    return
  }
  const place = (u: number, v: number, over: number) => {
    const y = high - v * h
    return onFront(s, u * h, y, out(y), over * h)
  }
  if (neck === 'collar') {
    const flat = strip(6, 5)
    for (const side of [1, -1]) {
      // A four-cornered leaf from the middle of the neck to the shoulder, its point down.
      const points = flat.points.map(([across, v]) => {
        const u = (side * across + 1) / 2
        const x = lerp(lerp(0.003, 0.034, v), lerp(0.07, 0.076, v), u)
        return [side * x, lerp(lerp(-0.004, 0.064, v), lerp(-0.008, 0.03, v), u)] as const
      })
      patch(cut, { ...flat, points }, place, {
        ...{ color: mix(color, [255, 255, 255], 0.22), hang, over: open ? 0.007 : 0.005, down: -0.004 },
      })
    }
  }
}

/** The skin that a deep neck shows: a wedge on the innermost top. */
export function wedgeOn(cut: Cut, bones: Bones, top: Top, layer: number, skin: Rgb): void {
  if (top.neck !== 'v') return
  const s = bones.sizes
  const h = s.height
  const place = (u: number, v: number, over: number) => {
    const y = s.shoulder - (0.008 + v) * h
    return onFront(s, u * h, y, layerOut(s, layer) + 0.03 * h * smooth(v, 0, 0.3), over * h)
  }
  const flat = strip(8, 6)
  const points = flat.points.map(([u, v]) => [u * 0.062 * (1 - v), v * 0.1] as const)
  patch(cut, { ...flat, points }, place, { color: skin, hang: (at: Vec3) => bones.trunk(at[1]), over: 0.004 })
}

function buttonsOn(cut: Cut, bones: Bones, out: (y: number) => number, low: number, color: Rgb): void {
  const s = bones.sizes
  const top = s.shoulder - 0.085 * s.height
  for (const t of [0.05, 0.42, 0.79]) {
    const y = lerp(top, Math.max(low, s.hip), t)
    const size = 0.0095 * s.height
    patch(cut, disc(12, 1), (u, v, over) => onFront(s, u * size, y + v * size, out(y + v * size), over), {
      color,
      hang: (at: Vec3) => bones.trunk(at[1]),
      over: 0.004 * s.height,
      down: -0.002,
    })
  }
}

/** A skirt: a cone from the waist, over whichever leg pushes it out. */
export function skirtOn(cut: Cut, bones: Bones, skirt: Extract<Garment, { kind: 'trousers' | 'skirt' }>): void {
  const s = bones.sizes
  const color = rgb(skirt.color ?? USUAL.skirt.color)
  const long = skirt.length ?? USUAL.skirt.length
  const low = lerp(s.hip - 0.02 * s.height, s.ankle, long)
  const high = lerp(s.hip, s.waist, 0.75)
  const flare = (0.02 + 0.1 * (skirt.flare ?? USUAL.skirt.flare) + 0.02 * (skirt.fit ?? USUAL.fit)) * s.height
  const rows = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((t) => lerp(high, low, t))
  wrapped(cut, bones, rows, (y) => layerOut(s, 0) + flare * ((high - y) / (high - low)), 0, color)
}
