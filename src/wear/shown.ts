/** Written by `bun scripts/format.ts` from the files themselves: what `wearGuide` shows of them. */

/** `src/wear/piece.ts`. */
export const PIECE_TYPES = `export type Side = 'left' | 'right'

/**
 * A place on a body, in the coordinates of a limb, so the same region fits every body. Every bound it names must hold.
 * A bound at the end of its scale (\`along\` from 0 or to 1) is no cut: the garment ends where the limb does.
 */
export interface Region {
  limb: 'torso' | 'neck' | 'arm' | 'hand' | 'leg' | 'foot'
  /** Left out: both sides. */
  side?: Side
  /** From, to down the limb, 0 to 1: arm and leg have their middle joint at 0.5 (\`BodyFacts.along\`). */
  along?: [number, number]
  /** From, to on the torso's scale for any limb, by height: 0 the base of the neck, 1 the crotch, 2.2 the floor. */
  level?: [number, number]
  /** From, to around the limb, 0 the front and 0.25 the person's left. \`[0.9, 0.1]\` is the front. */
  around?: [number, number]
  /** From, to in metres over the bare sole. */
  height?: [number, number]
}

/** What every piece says of itself. Pieces are built in their order, and each lies over the ones before it. */
interface Stuff {
  color: Color
  /** Default \`cloth\`. */
  material?: MaterialKind
  /** It hangs from the trunk instead of following it. Left out: it follows the skin. */
  falls?: Falls
}

/** How cloth falls from chest, belly and shoulder blades. */
export interface Falls {
  /** 0 it clings to the trunk, 1 it falls freely from what stands out furthest. */
  share: number
  /** The level (as \`Region.level\`) at which it is gathered to the body again: where a shirt is tucked in. */
  until?: number
}

/**
 * How a garment is cut around the neck. Lengths are shares of the neck's own: its radius for \`wide\`, its length
 * (base to the head's joint) for the heights.
 */
export interface Neckline {
  /** A round hole: 1 is as wide as the neck itself, 1.45 a round neck at its base. Lower at the throat than at the nape. */
  wide?: number
  /** How far in front of the neck's middle the hole's is, in radii of the neck: then it is higher at the nape. */
  forward?: number
  /** Horizontal stretch of the round hole (> 1 for a wide boat neckline). Default 1. */
  aspect?: number
  /** Vertical drop factor in front (> 0 elongates the cutout downward for a scoop neckline). Default 0. */
  drop?: number
  /** A line above which nothing is, for what goes up the neck: its height over the neck's base at the nape and at the throat. */
  back?: number
  front?: number
  /** A notch down the front: how far below the neck's base its tip is. */
  v?: number
  /** A square front cutout: half-width in neck radii (\`wide\`) and depth below the neck's base in neck lengths (\`deep\`). */
  square?: { wide: number; deep: number }
  /** Only so much from the hole and its notch is kept (without a hole: below the line): a collar. */
  band?: number
}

/** Pleats, gathers or ruffles around a ring of free cloth. */
export interface Pleats {
  /** Number of pleats around the full circumference (e.g. 12 to 24). */
  count: number
  /** How far each pleat crest stands out from the base ring, in metres. */
  depth: number
  /** 0 soft sinusoidal gathers/ruffles, 1 crisp accordion folds. Default 0.5. */
  sharp?: number
}

/** A ring of free cloth: its \`level\` (as \`Region.level\`) and how far from the body it hangs, in metres. */
export interface Ring {
  level: number
  out: number
  /** Optional smooth outward flare relative to the starting hip edge, in metres. */
  spread?: number
  /** Optional radial wave (pleats, gathers, or ruffles) around this ring. */
  pleats?: Pleats
}

/** Skin, cut out along its bounds and pushed out. */
export interface Cut extends Stuff {
  type: 'cut'
  /** The skin of any of these. */
  from: Region[]
  neck?: Neckline
  /** Metres over the skin; over a garment under it, it lies a little further out. */
  out: number
  /**
   * More room: nothing at the start of a region's \`along\`, \`level\` or \`height\` (one of them), \`out\` metres more at its end
   * and beyond; without any, all of the limb gets it. \`around\` limits which side does.
   */
  ease?: { in: Region; out: number }[]
  /** How often the cloth is smoothed: it then spans hollows instead of clinging. */
  smooth?: number
  /** Metres that its edges are turned in, towards the skin. */
  rim?: number
  /** \`all\`: it hides the skin and the garments under it; regions: only there; left out: nothing. */
  covers?: 'all' | Region[]
  /** Free cloth that falls from its lowest edge (the largest \`level\` it is cut at), ring by ring. */
  hang?: Ring[]
  /** The free cloth is a tail: only its front goes forward with the legs, the rest hangs. Without, one sits on it. */
  tail?: boolean
}

/** What a shoe stands on, under one foot. The person stands \`height\` higher. */
export interface Sole extends Stuff {
  type: 'sole'
  side: Side
  /** Metres of sole under the bare foot. */
  height: number
  /** Metres over the bare sole up to which the foot is inside it. */
  welt: number
  /** Metres over the skin, as the shoe's own \`out\`. */
  out: number
  /** Metres that it stands out around the shoe. */
  edge: number
  /** The shoe over it is closed: the skin of the foot under the welt is hidden too. */
  closed?: boolean
}

/** A small thing on the cloth: a button. It sits where a point of a limb is and moves with the skin there. */
export interface Solid extends Stuff {
  type: 'solid'
  shape: { disc: number } | { box: [number, number, number] }
  /** Where: a limb, how far down it and around it. */
  at: { limb: Region['limb']; side?: Side; along: number; around: number }
  /** Metres: thickness of a disc (>= 0.001), or minimum height over the skin for a box. */
  out: number
}

export type Piece = Cut | Sole | Solid`

/** `src/wear/program-types.ts`. */
export const WEAR_PROGRAM_TYPES = `/** A body as a garment program hears it: measures, vertical levels, heights and garment fields, with no vertices. */
export interface HeardBody {
  /** '' for somebody without one. */
  name: string
  /** 0 for somebody without one. Dice know it already. */
  seed: number
  build: Build
  /** Metres, barefoot. */
  height: number
  /** All 11 body measures in metres: height, chest, underbust, waist, hip, neck, shoulders, upperArm, thigh, arm, inseam. */
  body: Record<MeasureName, number>
  /** Key vertical levels on the torso scale (\`Region.level\` / \`Ring.level\`: 0 base of neck, 1 crotch). */
  levels: {
    waist: number
    hips: number
    crotch: number
    thigh: number
    knee: number
    calf: number
    ankle: number
    floor: number
  }
  /** Heights of key landmarks in metres over the bare soles (\`Region.height\`). */
  heights: {
    neck: number
    shoulder: number
    waist: number
    hips: number
    crotch: number
    knee: number
    ankle: number
  }
  /** Factors on natural proportions. */
  style: { head: number; eyes: number; hands: number; feet: number; plain: number }
  /** Garment entry fields from \`person.wear\`, with defaults filled in. */
  garment: {
    color: Color
    /** 0 tight, 1 loose. */
    fit: number
  }
  /** Which fields the garment entry itself set (\`['color', 'fit', 'values.length']\`). */
  given: string[]
}

/** Named dice handed to a garment program: the same name for the same person always gives the same number. */
export type WearDice = FigureDice
/** One option a garment program may export in \`export const options = { … } as const\`. */
export type WearOption = FigureOption
/** Up to 12 options exported by a garment program. */
export type WearOptions = FigureOptions

/** What a \`.wear.ts\` file exports as its default: \`export default function wear(body, dice, set)\`. */
export type WearFunction<Own extends WearOptions = WearOptions> = (
  body: HeardBody,
  dice: WearDice,
  set: OptionsOf<Own>,
) => Piece[]`

/** `examples/wear/cape.wear.ts`. */
export const SMALL_WEAR_PROGRAM = `import type { HeardBody, OptionsOf, Piece, Ring, WearDice } from 'formfolk'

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
  return \`#\${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}\`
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
}`
