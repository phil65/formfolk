/** A dress: composable upper bodice (sleeves, neckline, fit) + optional waist/belt band + lower skirt. */
import { USUAL } from '../person/shapes.js'
import type { Dress } from '../person/types.js'
import type { Body } from './body.js'
import { shade } from './colors.js'
import {
  collarPiece,
  HIPS,
  NECK_SPECS,
  skirtHemLevel,
  skirtRings,
  sleeveAlong,
  WAIST,
  waistbandPieces,
} from './components.js'
import type { Cut, Falls, Piece, Region } from './piece.js'

/** A dress as pieces: bodice, optional collar and waist/belt band, and free-hanging skirt rings. */
export function dressPieces(dress: Dress, body: Body): Piece[] {
  const usual = USUAL.dress
  const fit = dress.fit ?? USUAL.fit
  const color = dress.color ?? usual.color
  const sleeves = dress.sleeves ?? usual.sleeves
  const neck = NECK_SPECS[dress.neck ?? usual.neck]
  const hem = skirtHemLevel(body, dress.length ?? usual.length)
  const flare = dress.flare ?? usual.flare
  const pleats = dress.pleats ?? usual.pleats
  const out = 0.0035 + 0.004 * fit
  const loose = 0.035 * fit
  const sleeve = sleeves <= 0.01 ? 0.03 : sleeveAlong(sleeves)

  // Belted dresses cinch neatly at the waist; unbelted dresses drape smoothly from chest to skirt.
  const cinch = dress.belt !== undefined
  const falls: Falls = { share: Math.min(1, fit / 0.35), ...(cinch && { until: WAIST - 0.01 }) }

  const trunk: Region[] = [
    { limb: 'torso', level: [0, HIPS] },
    { limb: 'leg', level: [0, HIPS] },
  ]
  const rings = skirtRings(body, { from: HIPS, to: hem, fit, flare, pleats, baseOut: out + 0.006 })

  const main: Cut = {
    type: 'cut',
    color,
    from: [...trunk, { limb: 'neck' }, { limb: 'arm', along: [0, sleeve] }],
    neck: neck.line,
    out,
    ease: [
      { in: { limb: 'torso', level: cinch ? [WAIST, 0.12] : [0.12, HIPS] }, out: loose },
      { in: { limb: 'torso', level: [WAIST + 0.04, HIPS] }, out: 0.006 + 0.014 * fit },
      { in: { limb: 'leg', level: [WAIST + 0.04, HIPS] }, out: 0.006 + 0.014 * fit },
      ...(sleeves > 0.01
        ? [{ in: { limb: 'arm' as const, along: [0.05, Math.max(sleeve, 0.3)] as [number, number] }, out: 0.6 * loose }]
        : []),
    ],
    smooth: 10 + Math.round(14 * fit),
    rim: 0.004,
    covers: 'all',
    hang: rings,
  }

  const pieces: Piece[] = [main]
  if (neck.collar) {
    pieces.push(collarPiece(color, neck.collar, out + (neck.more ?? 0)))
  }
  if (dress.belt) {
    pieces.push(
      ...waistbandPieces(dress.belt, {
        level: WAIST,
        height: 0.055,
        out: out + 0.0025,
        smooth: 6,
        rim: 0.005,
        buckle: true,
      }),
    )
  } else if (cinch) {
    pieces.push(
      ...waistbandPieces(shade(color, 0.08), {
        level: WAIST,
        height: 0.036,
        out: out + 0.001,
        smooth: 6,
        rim: 0.004,
      }),
    )
  }
  return pieces.map((piece) => ({ ...piece, falls }))
}
