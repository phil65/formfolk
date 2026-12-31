import { USUAL } from '../person/shapes.js'
import type { Top } from '../person/types.js'
import { type Body, jointAt, levelOf } from './body.js'
import { shade } from './colors.js'
import {
  buttonPieces,
  coatHemLevel,
  collarPiece,
  FRONT_GAP,
  HIPS,
  HIPS_OPEN,
  lapelPiece,
  NECK_SPECS,
  sleeveAlong,
  tailRings,
  WAIST,
} from './components.js'
import type { Cut, Falls, Neckline, Piece, Region } from './piece.js'

export { HIPS, WAIST }

/** Metres of cloth over the skin (or the garment under it), by kind. */
const THICK: Record<Top['kind'], number> = { shirt: 0.003, sweater: 0.006, jacket: 0.008, coat: 0.01 }

/** `length` as the level of the hem: 0 at the ribs, 0.5 the hip, 1 the middle of the thigh. */
function hemOf(body: Body, length: number): number {
  const hip = jointAt(body.facts, 'left_leg')[1]
  const knee = jointAt(body.facts, 'left_knee')[1]
  const thigh = levelOf(body, (hip + knee) / 2)
  return length <= 0.5 ? 0.42 + (0.8 - 0.42) * 2 * length : 0.8 + (thigh - 0.8) * 2 * (length - 0.5)
}

/**
 * A shirt, sweater, jacket or coat as pieces. `tucked`: it ends inside what is worn over the hips, whatever its length.
 */
export function topPieces(top: Top, body: Body, how: { tucked?: boolean } = {}): Piece[] {
  const usual = USUAL[top.kind]
  const fit = top.fit ?? USUAL.fit
  const color = top.color ?? usual.color
  const coat = top.kind === 'coat'
  const outer = top.kind === 'jacket' || coat
  const open = outer && (top.open ?? (coat ? USUAL.coat.open : USUAL.jacket.open))
  const neck = NECK_SPECS[top.neck ?? usual.neck]
  // A jacket or coat's front is cut deeper, down to where it closes (unless given another neck like roll).
  const hasLapels = outer && (top.neck ?? usual.neck) === 'collar'
  const line: Neckline = hasLapels
    ? { wide: 1.5, forward: 0.9, back: 0.5, front: 0.5, v: open ? (coat ? 1.75 : 1.6) : coat ? 1.35 : 1.2 }
    : neck.line
  const length = top.length ?? usual.length
  const hem = how.tucked ? WAIST + 0.02 : coat ? coatHemLevel(body, length) : hemOf(body, length)
  const split = open ? HIPS_OPEN : HIPS
  const cutTo = Math.min(hem, split)
  const sleeve = sleeveAlong(top.sleeves ?? usual.sleeves)
  const out = THICK[top.kind] + 0.004 * fit
  const loose = 0.05 * fit + (coat ? 0.01 : 0)
  // Only a tight top clings to chest and belly, any other hangs from them.
  const falls: Falls = { share: Math.min(1, fit / 0.3), ...(how.tucked && { until: WAIST - 0.015 }) }
  const front: Pick<Region, 'around'> = open ? { around: [FRONT_GAP, 1 - FRONT_GAP] } : {}
  const trunk: Region[] = [
    { limb: 'torso', level: [0, cutTo], ...front },
    { limb: 'leg', level: [0, cutTo] },
  ]
  const rings = tailRings(body, { from: split, to: hem, out, flare: coat ? 0.04 + 0.04 * fit : 0 })
  const main: Cut = {
    type: 'cut',
    color,
    from: [...trunk, { limb: 'neck' }, { limb: 'arm', along: [0, sleeve] }],
    neck: line,
    out,
    // Loose cloth is wider towards the hem; tucked in it is wide above the waist and narrow where it goes in.
    ease: [
      { in: { limb: 'torso', level: how.tucked ? [cutTo, cutTo - 0.18] : [0.12, cutTo] }, out: loose },
      { in: { limb: 'leg', level: [0.12, cutTo] }, out: how.tucked ? 0 : loose },
      { in: { limb: 'arm', along: [0.05, Math.max(sleeve, 0.3)] }, out: 0.6 * loose },
    ],
    smooth: 8 + Math.round(20 * fit) + (outer ? 4 : 0),
    rim: outer || top.kind === 'sweater' ? 0.006 : 0.004,
    // Under an open jacket or coat one sees in from the front: it hides only the back and the arms.
    covers: open ? [{ limb: 'torso', level: [0, cutTo], around: [0.2, 0.8] }, { limb: 'arm' }] : 'all',
    ...(rings.length > 0 && { hang: rings, tail: true }),
  }
  const pieces: Piece[] = [main]
  if (hasLapels) {
    pieces.push(lapelPiece(color, line, out, main.smooth!, front, coat ? 0.36 : 0.3))
  } else if (neck.collar) {
    pieces.push(collarPiece(color, neck.collar, out + (neck.more ?? 0)))
  }
  if (top.kind === 'sweater') {
    // Ribbed ends, a little darker and thicker.
    const rib = { type: 'cut', color: shade(color, 0.1), out: out + 0.001, smooth: 2, rim: 0.006 } as const
    if (sleeve > 0.3) pieces.push({ ...rib, from: [{ limb: 'arm', along: [sleeve - 0.07, sleeve] }], ease: main.ease! })
    if (!how.tucked && hem <= split) {
      pieces.push({
        ...rib,
        from: [
          { limb: 'torso', level: [hem - 0.07, hem] },
          { limb: 'leg', level: [hem - 0.07, hem] },
        ],
        ease: main.ease!,
      })
    }
  }
  if ((outer && !open) || (top.kind === 'shirt' && top.neck === 'collar')) {
    // Buttons down the front, from under the notch to above the hem.
    const from = 0.03 + (line.v ?? 0) * (body.neck.length / (body.top - body.crotch))
    const to = Math.min(cutTo, HIPS) - (coat ? 0.04 : 0.08)
    const count = coat ? 4 : outer ? 3 : Math.max(2, Math.round((to - from) / 0.11))
    pieces.push(
      ...buttonPieces({
        from,
        to,
        count,
        color: outer ? shade(color, 0.45) : shade(color, 0.12),
        radius: coat ? 0.013 : outer ? 0.011 : 0.006,
      }),
    )
  }
  return pieces.map((piece) => ({ ...piece, falls }))
}
