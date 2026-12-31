import type { HeardBody, OptionsOf, Piece, Ring, WearDice } from 'formfolk'

export const options = {
  length: {
    type: 'number',
    minimum: 0.25,
    maximum: 0.88,
    default: 0.7,
    description: '0.25 hip, 0.5 knee, 0.88 low calf.',
  },
  flare: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.5,
    description: 'How wide the cape sweeps below the hips.',
  },
  clasp: { type: 'boolean', default: true, description: 'A front neck clasp.' },
} as const

function hexRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
}

function darken(hex: string, amount: number): string {
  const [r, g, b] = hexRgb(hex).map((c) => Math.max(0, Math.round(c * (1 - amount)))) as [number, number, number]
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

const clamp = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback

/** A draped shoulder cape with an open front, collar band, optional clasp, and flowing tail. */
export default function wear(body: HeardBody, _dice: WearDice, set: OptionsOf<typeof options>): Piece[] {
  const length = clamp(set.length, options.length.minimum, options.length.maximum, options.length.default)
  const flare = clamp(set.flare, options.flare.minimum, options.flare.maximum, options.flare.default)
  const clasp = typeof set.clasp === 'boolean' ? set.clasp : options.clasp.default
  const color = body.given.includes('color') ? body.garment.color : '#6e2b33'
  const out = 0.011 + 0.004 * body.garment.fit
  const split = 0.72
  const hem =
    length <= 0.5
      ? body.levels.hips + (body.levels.knee - body.levels.hips) * (length * 2)
      : body.levels.knee + (body.levels.ankle - body.levels.knee) * ((length - 0.5) * 2)

  const rings: Ring[] = []
  const count = Math.max(2, Math.ceil((hem - split) / 0.08))
  const torsoMetres = body.heights.neck - body.heights.crotch
  for (let i = 1; i <= count; i++) {
    const share = i / count
    const level = split + (hem - split) * share
    const drop = (level - split) * torsoMetres
    rings.push({
      level,
      out: out + 0.014,
      spread: (0.06 + 0.14 * flare) * drop,
    })
  }

  const neck = { wide: 1.42, forward: 0.35, back: 0.68, front: 0.68 }
  const falls = { share: 1 }

  const pieces: Piece[] = [
    {
      type: 'cut',
      color,
      from: [
        { limb: 'torso', level: [0, split], around: [0.11, 0.89] },
        { limb: 'neck', around: [0.06, 0.94] },
        { limb: 'arm', along: [0, 0.15] },
      ],
      neck,
      out,
      ease: [
        { in: { limb: 'torso', level: [0.08, split] }, out: 0.035 + 0.02 * flare },
        { in: { limb: 'arm', along: [0.02, 0.15] }, out: 0.028 },
      ],
      smooth: 18,
      rim: 0.006,
      hang: rings,
      tail: true,
      falls,
    },
    {
      type: 'cut',
      color: darken(color, 0.18),
      from: [
        { limb: 'torso', around: [0.04, 0.96] },
        { limb: 'neck', around: [0.04, 0.96] },
      ],
      neck: { wide: 0.5, forward: 0.1, back: 0.72, front: 0.52, band: 0.42 },
      out: out + 0.003,
      smooth: 6,
      rim: 0.004,
      falls,
    },
  ]

  if (clasp) {
    pieces.push({
      type: 'solid',
      color: '#c9a13a',
      shape: { disc: 0.015 },
      at: { limb: 'torso', along: 0.04, around: 0 },
      out: 0.004,
      falls,
    })
  }

  return pieces
}
