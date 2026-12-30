import { USUAL } from '../person/shapes.js'
import type { Top } from '../person/types.js'
import { type Body, jointAt, levelOf } from './body.js'
import { shade } from './colors.js'
import type { Cut, Falls, Neckline, Piece, Region, Ring, Solid } from './piece.js'

/** Where trousers and skirts begin, as a level: under the navel. */
export const WAIST = 0.6
/** The lowest level at which cloth can still follow the body: below it there are two legs, and it hangs free. */
export const HIPS = 0.86
/** The same for a garment that is open in front: above every vertex of a leg. */
const HIPS_OPEN = 0.72

/** Metres of cloth over the skin (or the garment under it), by kind. */
const THICK = { shirt: 0.003, sweater: 0.006, jacket: 0.008 }
/** Half of the gap of an open jacket, as a share of the way around the trunk. */
const GAP = 0.035

/**
 * A round neck at the base of the neck; the line keeps cloth off the neck of somebody whose neck is thick. It is over
 * where the shoulders rise to the neck: lower, it cuts a slit along the top of each.
 */
const ROUND: Neckline = { wide: 1.45, forward: 0.45, back: 0.7, front: 0.7 }

/** How each neckline is cut, and what stands on it. */
const NECKS: Record<NonNullable<Top['neck']>, { line: Neckline; collar?: Neckline; more?: number }> = {
  crew: { line: { ...ROUND } },
  v: { line: { ...ROUND, v: 0.95 } },
  // A collar stands on the neck up to its line and lies on the shoulders around it.
  collar: {
    line: { ...ROUND, wide: 1.4, v: 0.4 },
    collar: { wide: 0.6, forward: 0.1, back: 0.75, front: 0.45, band: 0.5 },
    more: 0.003,
  },
  roll: {
    line: { back: 0.8, front: 0.45 },
    collar: { wide: 0.3, back: 0.84, front: 0.48, band: 0.45 },
    more: 0.005,
  },
}

/** `length` as the level of the hem: 0 at the ribs, 0.5 the hip, 1 the middle of the thigh. */
function hemOf(body: Body, length: number): number {
  const hip = jointAt(body.facts, 'left_leg')[1]
  const knee = jointAt(body.facts, 'left_knee')[1]
  const thigh = levelOf(body, (hip + knee) / 2)
  return length <= 0.5 ? 0.42 + (0.8 - 0.42) * 2 * length : 0.8 + (thigh - 0.8) * 2 * (length - 0.5)
}

/**
 * A shirt, sweater or jacket as pieces. `tucked`: it ends inside what is worn over the hips, whatever its length.
 */
export function topPieces(top: Top, body: Body, how: { tucked?: boolean } = {}): Piece[] {
  const usual = USUAL[top.kind]
  const fit = top.fit ?? USUAL.fit
  const color = top.color ?? usual.color
  const open = top.kind === 'jacket' && (top.open ?? USUAL.jacket.open)
  const neck = NECKS[top.neck ?? usual.neck]
  const jacket = top.kind === 'jacket'
  // A jacket's front is cut deeper, down to where it closes.
  const line: Neckline = jacket ? { wide: 1.5, forward: 0.9, back: 0.5, front: 0.5, v: open ? 1.6 : 1.2 } : neck.line
  const hem = how.tucked ? WAIST + 0.02 : hemOf(body, top.length ?? usual.length)
  const split = open ? HIPS_OPEN : HIPS
  const cutTo = Math.min(hem, split)
  const sleeve = 0.05 + 0.88 * (top.sleeves ?? usual.sleeves)
  const out = THICK[top.kind] + 0.004 * fit
  const loose = 0.05 * fit
  // Only a tight top clings to chest and belly, any other hangs from them.
  const falls: Falls = { share: Math.min(1, fit / 0.3), ...(how.tucked && { until: WAIST - 0.015 }) }
  const front: Pick<Region, 'around'> = open ? { around: [GAP, 1 - GAP] } : {}
  const trunk: Region[] = [
    { limb: 'torso', level: [0, cutTo], ...front },
    { limb: 'leg', level: [0, cutTo] },
  ]
  const rings: Ring[] = []
  const many = Math.ceil((hem - split) / 0.07)
  for (let ring = 1; ring <= many; ring++) {
    rings.push({ level: split + ((hem - split) * ring) / many, out: out + 0.004 })
  }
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
    smooth: 8 + Math.round(20 * fit) + (jacket ? 4 : 0),
    rim: jacket || top.kind === 'sweater' ? 0.006 : 0.004,
    // Under an open jacket one sees in from the front: it hides only the back and the arms.
    covers: open ? [{ limb: 'torso', level: [0, cutTo], around: [0.2, 0.8] }, { limb: 'arm' }] : 'all',
    ...(rings.length > 0 && { hang: rings, tail: true }),
  }
  const pieces: Piece[] = [main]
  if (jacket) {
    // Lapels: a band along the edge of the hole and the notch.
    pieces.push({
      type: 'cut',
      color: shade(color, 0.1),
      from: [{ limb: 'torso', ...front }, { limb: 'neck' }],
      neck: { ...line, band: 0.3 },
      out,
      smooth: main.smooth!,
      rim: 0.004,
    })
  } else if (neck.collar) {
    pieces.push({
      type: 'cut',
      color,
      from: [
        { limb: 'torso', around: [0.012, 0.988] },
        { limb: 'neck', around: [0.03, 0.97] },
      ],
      neck: neck.collar,
      out: out + (neck.more ?? 0),
      smooth: 2,
      rim: 0.004,
    })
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
  if ((jacket && !open) || (top.kind === 'shirt' && top.neck === 'collar')) {
    // Buttons down the front, from under the notch to above the hem.
    const from = 0.03 + (line.v ?? 0) * (body.neck.length / (body.top - body.crotch))
    const to = Math.min(cutTo, HIPS) - 0.08
    const buttons = jacket ? 3 : Math.max(2, Math.round((to - from) / 0.11))
    for (let button = 0; button < buttons; button++) {
      const along = from + ((to - from) * (button + 0.5)) / buttons
      const solid: Solid = {
        type: 'solid',
        color: jacket ? shade(color, 0.45) : shade(color, 0.12),
        shape: { disc: jacket ? 0.011 : 0.006 },
        at: { limb: 'torso', along, around: 0 },
        out: 0.0015,
      }
      pieces.push(solid)
    }
  }
  return pieces.map((piece) => ({ ...piece, falls }))
}
