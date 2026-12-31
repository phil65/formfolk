import { USUAL } from '../person/shapes.js'
import type { Bottom } from '../person/types.js'
import type { Body } from './body.js'
import { shade } from './colors.js'
import { HIPS, skirtHemLevel, skirtRings, WAIST } from './components.js'
import type { Cut, Piece } from './piece.js'

/** `length` of trousers as `along` of the leg: 0 just under the crotch, 0.5 the knee, 1 the ankle. */
const legOf = (length: number) => (length <= 0.5 ? 0.17 + 0.66 * length : 0.5 + 0.98 * (length - 0.5))

function trousers(bottom: Bottom, fit: number, color: string): Piece[] {
  const end = legOf(bottom.length ?? USUAL.trousers.length)
  const out = 0.004 + 0.004 * fit
  const main: Cut = {
    type: 'cut',
    color,
    from: [
      { limb: 'torso', level: [WAIST, 9] },
      { limb: 'leg', along: [0, end] },
    ],
    out,
    // Trousers hang from the thigh: the further down, the further from the leg.
    ease: [
      { in: { limb: 'leg', along: [0.05, Math.min(end, 0.5)] }, out: 0.004 + 0.022 * fit },
      { in: { limb: 'leg', along: [0.5, Math.max(end, 0.51)] }, out: 0.004 + 0.035 * fit + 0.06 * (bottom.flare ?? 0) },
    ],
    smooth: 8 + Math.round(16 * fit),
    rim: 0.005,
    covers: 'all',
  }
  const band: Cut = {
    type: 'cut',
    color: shade(color, 0.12),
    from: [{ limb: 'torso', level: [WAIST, WAIST + 0.05] }],
    out: out + 0.0005,
    smooth: main.smooth!,
    rim: 0.005,
  }
  return [main, band]
}

function skirt(bottom: Bottom, body: Body, fit: number, color: string): Piece[] {
  const hem = skirtHemLevel(body, bottom.length ?? USUAL.skirt.length)
  const flare = bottom.flare ?? USUAL.skirt.flare
  const pleats = bottom.pleats ?? USUAL.skirt.pleats
  const out = 0.004 + 0.004 * fit
  const rings = skirtRings(body, { from: HIPS, to: hem, fit, flare, pleats })
  const main: Cut = {
    type: 'cut',
    color,
    from: [
      { limb: 'torso', level: [WAIST, HIPS] },
      { limb: 'leg', level: [0, HIPS] },
    ],
    out,
    ease: [
      { in: { limb: 'torso', level: [WAIST + 0.05, HIPS] }, out: 0.006 + 0.014 * fit },
      { in: { limb: 'leg', level: [WAIST + 0.05, HIPS] }, out: 0.006 + 0.014 * fit },
    ],
    smooth: 10 + Math.round(10 * fit),
    rim: 0.005,
    covers: 'all',
    hang: rings,
  }
  return [main]
}

/** Trousers or a skirt as pieces. */
export function bottomPieces(bottom: Bottom, body: Body): Piece[] {
  const fit = bottom.fit ?? USUAL.fit
  const color = bottom.color ?? USUAL[bottom.kind].color
  return bottom.kind === 'skirt' ? skirt(bottom, body, fit, color) : trousers(bottom, fit, color)
}
