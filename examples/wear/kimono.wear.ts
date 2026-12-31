import type { HeardBody, OptionsOf, Piece, Ring, WearDice } from 'formfolk'

export const options = {
  length: { type: 'number', minimum: 0.55, maximum: 0.84, default: 0.8, description: '0.55 knee, 0.84 long.' },
  sleeves: { type: 'number', minimum: 0.45, maximum: 0.92, default: 0.72, description: 'Wide kimono sleeve length.' },
  obiColor: { type: 'string', format: 'color', default: '#a8333a', description: 'Color of the wide obi waist sash.' },
} as const

function darken(hex: string, amount: number): string {
  const rgb = [1, 3, 5].map((i) => Math.max(0, Math.round(Number.parseInt(hex.slice(i, i + 2), 16) * (1 - amount))))
  return `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

const clamp = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback

/** A wrapped kimono with wide sleeves, deep V-collar band, wide obi sash and back knot. */
export default function wear(body: HeardBody, _dice: WearDice, set: OptionsOf<typeof options>): Piece[] {
  const length = clamp(set.length, options.length.minimum, options.length.maximum, options.length.default)
  const sleeves = clamp(set.sleeves, options.sleeves.minimum, options.sleeves.maximum, options.sleeves.default)
  const obiColor =
    typeof set.obiColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(set.obiColor) ? set.obiColor : options.obiColor.default
  const color = body.given.includes('color') ? body.garment.color : '#263859'
  const trim = darken(color, 0.25)
  const out = 0.006 + 0.003 * body.garment.fit
  const waist = body.levels.waist
  const hips = body.levels.hips
  const hem = body.levels.knee + (body.levels.ankle - body.levels.knee) * ((length - 0.5) * 2)

  const rings: Ring[] = []
  const count = Math.max(3, Math.ceil((hem - hips) / 0.07))
  const torsoMetres = body.heights.neck - body.heights.crotch
  for (let i = 1; i <= count; i++) {
    const level = hips + ((hem - hips) * i) / count
    rings.push({
      level,
      out: out + 0.01,
      spread: 0.03 * (level - hips) * torsoMetres,
    })
  }

  const neck = { wide: 1.48, forward: 0.75, back: 0.56, front: 0.56, v: 1.45 }
  const sleeveEnd = 0.05 + 0.88 * sleeves
  const falls = { share: 0.85, until: waist }

  return [
    {
      type: 'cut',
      color,
      from: [
        { limb: 'torso', level: [0, hips] },
        { limb: 'leg', level: [0, hips] },
        { limb: 'neck' },
        { limb: 'arm', along: [0, sleeveEnd] },
      ],
      neck,
      out,
      ease: [
        { in: { limb: 'torso', level: [0.12, hips] }, out: 0.025 },
        { in: { limb: 'arm', along: [0.1, sleeveEnd] }, out: 0.065 },
      ],
      smooth: 16,
      rim: 0.006,
      covers: 'all',
      hang: rings,
      falls,
    },
    // Overlapping wrap collar band along the deep V.
    {
      type: 'cut',
      color: trim,
      from: [{ limb: 'torso' }, { limb: 'neck' }],
      neck: { ...neck, band: 0.34 },
      out: out + 0.002,
      smooth: 12,
      rim: 0.004,
      falls,
    },
    // Wide obi sash around the waist.
    {
      type: 'cut',
      color: obiColor,
      from: [{ limb: 'torso', level: [waist - 0.07, waist + 0.08] }],
      out: out + 0.005,
      smooth: 8,
      rim: 0.006,
      falls,
    },
    // Decorative obijime cord across the center of the obi.
    {
      type: 'cut',
      color: '#e6c567',
      from: [{ limb: 'torso', level: [waist - 0.008, waist + 0.012] }],
      out: out + 0.007,
      smooth: 4,
      rim: 0.003,
      falls,
    },
    // Obi knot (taiko) at the back of the waist.
    {
      type: 'solid',
      color: obiColor,
      shape: { box: [0.14, 0.14, 0.045] },
      at: { limb: 'torso', along: waist + 0.01, around: 0.5 },
      out: 0.006,
      falls,
    },
  ]
}
