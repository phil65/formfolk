import type { HeardBody, Neckline, OptionsOf, Piece, Ring, WearDice } from 'formfolk'

export const options = {
  neck: {
    type: 'string',
    enum: ['crew', 'v', 'scoop', 'square', 'boat'],
    default: 'square',
    description: 'Bodice neckline shape.',
  },
  sleeves: { type: 'number', minimum: 0, maximum: 1, default: 0.3, description: '0 sleeveless, 0.5 elbow, 1 wrist.' },
  length: { type: 'number', minimum: 0.25, maximum: 0.8, default: 0.62, description: '0.25 mini, 0.5 knee, 0.8 midi.' },
  pleats: { type: 'integer', minimum: 8, maximum: 24, default: 18, description: 'Number of pleats around the skirt.' },
  belt: {
    type: 'string',
    anyOf: [{ enum: ['none'] }, { format: 'color' }],
    default: '#2f231e',
    description: 'Waist belt color, or "none".',
  },
} as const

function neckLine(style: OptionsOf<typeof options>['neck']): Neckline {
  if (style === 'v') return { wide: 1.45, forward: 0.45, back: 0.68, front: 0.68, v: 0.95 }
  if (style === 'scoop') return { wide: 1.58, forward: 0.68, drop: 0.58, back: 0.64, front: 0.64 }
  if (style === 'square')
    return { wide: 1.38, forward: 0.25, back: 0.64, front: 0.64, square: { wide: 1.55, deep: 0.82 } }
  if (style === 'boat') return { wide: 1.32, forward: 0.3, aspect: 1.72, back: 0.58, front: 0.58 }
  return { wide: 1.45, forward: 0.45, back: 0.7, front: 0.7 }
}

const clamp = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback

/** A GarmentCode-style modular pleated dress: bodice + waist sash + crisp accordion-pleated skirt. */
export default function wear(body: HeardBody, _dice: WearDice, set: OptionsOf<typeof options>): Piece[] {
  const neckStyle = options.neck.enum.includes(set.neck) ? set.neck : options.neck.default
  const sleeves = clamp(set.sleeves, options.sleeves.minimum, options.sleeves.maximum, options.sleeves.default)
  const length = clamp(set.length, options.length.minimum, options.length.maximum, options.length.default)
  const pleats = Math.round(clamp(set.pleats, options.pleats.minimum, options.pleats.maximum, options.pleats.default))
  const belt =
    set.belt === 'none' || (typeof set.belt === 'string' && /^#[0-9a-fA-F]{6}$/.test(set.belt))
      ? set.belt
      : options.belt.default
  const color = body.given.includes('color') ? body.garment.color : '#2f5d62'
  const fit = body.garment.fit
  const out = 0.004 + 0.003 * fit
  const waist = body.levels.waist
  const hips = body.levels.hips
  const hem =
    length <= 0.5
      ? body.levels.crotch + (body.levels.knee - body.levels.crotch) * (length * 2)
      : body.levels.knee + (body.levels.ankle - body.levels.knee) * ((length - 0.5) * 2)

  const rings: Ring[] = []
  const count = Math.max(3, Math.ceil((hem - hips) / 0.065))
  const torsoMetres = body.heights.neck - body.heights.crotch
  for (let i = 1; i <= count; i++) {
    const share = i / count
    const level = hips + (hem - hips) * share
    const drop = (level - hips) * torsoMetres
    rings.push({
      level,
      out: out + 0.008 + 0.015 * fit,
      spread: 0.11 * drop,
      pleats: {
        count: pleats,
        depth: 0.004 + 0.016 * share,
        sharp: 0.85,
      },
    })
  }

  const sleeve = sleeves <= 0.02 ? 0.03 : 0.05 + 0.88 * sleeves
  const falls = { share: Math.min(1, fit / 0.35), until: waist - 0.01 }

  const pieces: Piece[] = [
    {
      type: 'cut',
      color,
      from: [
        { limb: 'torso', level: [0, hips] },
        { limb: 'leg', level: [0, hips] },
        { limb: 'neck' },
        { limb: 'arm', along: [0, sleeve] },
      ],
      neck: neckLine(neckStyle),
      out,
      ease: [
        { in: { limb: 'torso', level: [waist, 0.12] }, out: 0.025 * fit },
        { in: { limb: 'torso', level: [waist + 0.04, hips] }, out: 0.008 + 0.012 * fit },
        { in: { limb: 'leg', level: [waist + 0.04, hips] }, out: 0.008 + 0.012 * fit },
        ...(sleeves > 0.02
          ? [
              {
                in: { limb: 'arm' as const, along: [0.05, Math.max(sleeve, 0.3)] as [number, number] },
                out: 0.02 * fit,
              },
            ]
          : []),
      ],
      smooth: 12,
      rim: 0.004,
      covers: 'all',
      hang: rings,
      falls,
    },
  ]

  if (belt !== 'none') {
    pieces.push(
      {
        type: 'cut',
        color: belt,
        from: [{ limb: 'torso', level: [waist - 0.028, waist + 0.028] }],
        out: out + 0.003,
        smooth: 6,
        rim: 0.005,
        falls,
      },
      {
        type: 'solid',
        color: '#c9a13a',
        shape: { box: [0.032, 0.026, 0.006] },
        at: { limb: 'torso', along: waist, around: 0 },
        out: 0.004,
        falls,
      },
    )
  }

  return pieces
}
