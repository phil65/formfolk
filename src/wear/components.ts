/** Reusable garment components: necklines, collars, lapels, waistbands, skirt rings, coat tails, and buttons. */
import type { Color, Neck } from '../person/types.js'
import { type Body, jointAt, levelOf } from './body.js'
import { shade } from './colors.js'
import type { Cut, Neckline, Piece, Ring, Region, Solid } from './piece.js'

/** Where trousers, skirts and dress waistbands sit, as a level: under the navel. */
export const WAIST = 0.6
/** The lowest level at which cloth can still follow the body: below it there are two legs, and it hangs free. */
export const HIPS = 0.86
/** The same for a garment that is open in front: above every vertex of a leg. */
export const HIPS_OPEN = 0.72
/** Half of the gap of an open jacket or coat, as a share of the way around the trunk. */
export const FRONT_GAP = 0.035

/**
 * A round neck at the base of the neck; the line keeps cloth off the neck of somebody whose neck is thick. It is over
 * where the shoulders rise to the neck: lower, it cuts a slit along the top of each.
 */
export const ROUND_NECK: Neckline = { wide: 1.45, forward: 0.45, back: 0.7, front: 0.7 }

export interface NeckSpec {
  line: Neckline
  collar?: Neckline
  more?: number
}

/** How each named neckline is cut, and what collar band stands on it. */
export const NECK_SPECS: Record<Neck, NeckSpec> = {
  crew: { line: { ...ROUND_NECK } },
  v: { line: { ...ROUND_NECK, v: 0.95 } },
  scoop: { line: { wide: 1.58, forward: 0.68, drop: 0.58, back: 0.64, front: 0.64 } },
  square: {
    line: { wide: 1.38, forward: 0.25, back: 0.64, front: 0.64, square: { wide: 1.55, deep: 0.82 } },
  },
  boat: { line: { wide: 1.32, forward: 0.3, aspect: 1.72, back: 0.58, front: 0.58 } },
  // A collar stands on the neck up to its line and lies on the shoulders around it.
  collar: {
    line: { ...ROUND_NECK, wide: 1.18, v: 0.14 },
    collar: { wide: 0.68, forward: 0.14, back: 0.78, front: 0.48, band: 0.72 },
    more: 0.003,
  },
  roll: {
    line: { back: 0.8, front: 0.45 },
    collar: { wide: 0.3, back: 0.84, front: 0.48, band: 0.45 },
    more: 0.005,
  },
}

const cloneNeck = (line: Neckline): Neckline => ({
  ...line,
  ...(line.square && { square: { ...line.square } }),
})

/** Returns a fresh deep copy of `NECK_SPECS[neck]` so callers mutating `piecesOf(...)` cannot pollute shared specs. */
export function neckSpecOf(neck: Neck): NeckSpec {
  const spec = NECK_SPECS[neck]
  return {
    line: cloneNeck(spec.line),
    ...(spec.collar && { collar: cloneNeck(spec.collar) }),
    ...(spec.more !== undefined && { more: spec.more }),
  }
}

/** Sleeve length on the arm's `along` scale from a 0..1 share. */
export const sleeveAlong = (sleeves: number): number => 0.05 + 0.88 * sleeves

/** `length` of a skirt or dress as the level of its hem: 0 just under the crotch, 0.5 the knee, 1 above the ankle. */
export function skirtHemLevel(body: Body, length: number): number {
  const knee = jointAt(body.facts, 'left_knee')[1]
  const ankle = jointAt(body.facts, 'left_foot')[1]
  const high = body.crotch - 0.05
  return levelOf(
    body,
    length <= 0.5 ? high + (knee - high) * 2 * length : knee + (ankle + 0.045 - knee) * 2 * (length - 0.5),
  )
}

/** `length` of a coat as the level of its hem: 0 at the hip, 0.5 the knee, 1 low calf above the ankle. */
export function coatHemLevel(body: Body, length: number): number {
  const knee = jointAt(body.facts, 'left_knee')[1]
  const ankle = jointAt(body.facts, 'left_foot')[1]
  const hip = body.top - 0.78 * (body.top - body.crotch)
  return levelOf(
    body,
    length <= 0.5 ? hip + (knee - hip) * 2 * length : knee + (ankle + 0.1 - knee) * 2 * (length - 0.5),
  )
}

/** Free-cloth rings for a skirt or dress from `from` level down to `to` level, with optional flare and pleats. */
export function skirtRings(
  body: Body,
  {
    from = HIPS,
    to,
    fit,
    flare,
    pleats = 0,
    baseOut = 0.01,
  }: { from?: number; to: number; fit: number; flare: number; pleats?: number; baseOut?: number },
): Ring[] {
  const rings: Ring[] = []
  const span = Math.max(0.04, to - from)
  const many = Math.max(1, Math.ceil(span / 0.07))
  const metres = body.top - body.crotch
  const hasPleats = pleats > 0.01
  const count = 16
  const maxDepth = hasPleats ? 0.004 + 0.014 * pleats : 0
  const sharp = 0.25 + 0.75 * pleats
  for (let ring = 1; ring <= many; ring++) {
    const share = ring / many
    const level = from + span * share
    const drop = (level - from) * metres
    const out = baseOut + 0.02 * fit + 0.12 * flare * drop
    const spread = 0.22 * flare * drop
    rings.push({
      level,
      out,
      ...(spread > 0 && { spread }),
      ...(hasPleats && { pleats: { count, depth: maxDepth * (0.2 + 0.8 * share), sharp } }),
    })
  }
  return rings
}

/** Free-cloth rings for a jacket or coat tail below `from` level down to `to` level. */
export function tailRings(
  body: Body,
  { from, to, out, flare = 0 }: { from: number; to: number; out: number; flare?: number },
): Ring[] {
  if (to <= from) return []
  const rings: Ring[] = []
  const many = Math.max(1, Math.ceil((to - from) / 0.07))
  const metres = body.top - body.crotch
  for (let ring = 1; ring <= many; ring++) {
    const level = from + ((to - from) * ring) / many
    const spread = flare * (level - from) * metres
    rings.push({ level, out: out + 0.006, ...(spread > 0 && { spread }) })
  }
  return rings
}

/** A clean collar band cut around the neck (smoothed to avoid lumpiness). */
export function collarPiece(color: Color, neck: Neckline, out: number, smooth = 6): Cut {
  return {
    type: 'cut',
    color,
    from: [
      { limb: 'torso', around: [0.015, 0.985] },
      { limb: 'neck', around: [0.015, 0.985] },
    ],
    neck,
    out,
    smooth,
    rim: 0.004,
  }
}

/** Lapels along the front V-opening of a jacket or coat. */
export function lapelPiece(
  color: Color,
  line: Neckline,
  out: number,
  smooth: number,
  front: Pick<Region, 'around'>,
  band = 0.3,
): Cut {
  return {
    type: 'cut',
    color: shade(color, 0.1),
    from: [{ limb: 'torso', ...front }, { limb: 'neck' }],
    neck: { ...line, band },
    out,
    smooth,
    rim: 0.004,
  }
}

/** A waistband or belt band around the waist, with an optional buckle box at front center. */
export function waistbandPieces(
  color: Color,
  {
    level = WAIST,
    height = 0.045,
    out,
    smooth,
    rim = 0.005,
    buckle = false,
  }: { level?: number; height?: number; out: number; smooth: number; rim?: number; buckle?: boolean },
): Piece[] {
  const half = height / 2
  const band: Cut = {
    type: 'cut',
    color,
    from: [{ limb: 'torso', level: [level - half, level + half] }],
    out,
    smooth,
    rim,
  }
  if (!buckle) return [band]
  const clasp: Solid = {
    type: 'solid',
    color: shade(color, 0.35),
    shape: { box: [0.032, 0.026, 0.006] },
    at: { limb: 'torso', along: level, around: 0 },
    out: 0.004,
  }
  return [band, clasp]
}

/** A vertical row of buttons down the front center of the torso. */
export function buttonPieces({
  from,
  to,
  count,
  color,
  radius,
  out = 0.0015,
}: {
  from: number
  to: number
  count: number
  color: Color
  radius: number
  out?: number
}): Solid[] {
  const solids: Solid[] = []
  for (let button = 0; button < count; button++) {
    const along = from + ((to - from) * (button + 0.5)) / count
    solids.push({
      type: 'solid',
      color,
      shape: { disc: radius },
      at: { limb: 'torso', along, around: 0 },
      out,
    })
  }
  return solids
}
