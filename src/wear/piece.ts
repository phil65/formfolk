import type { MaterialKind } from '../figure/types.js'
import type { Color } from '../person/types.js'

export type Side = 'left' | 'right'

/**
 * A place on a body, in the coordinates of a limb, so the same region fits every body. Every bound it names must hold.
 * A bound at the end of its scale (`along` from 0 or to 1) is no cut: the garment ends where the limb does.
 */
export interface Region {
  limb: 'torso' | 'neck' | 'arm' | 'hand' | 'leg' | 'foot'
  /** Left out: both sides. */
  side?: Side
  /** From, to down the limb, 0 to 1: arm and leg have their middle joint at 0.5 (`BodyFacts.along`). */
  along?: [number, number]
  /** From, to on the torso's scale for any limb, by height: 0 the base of the neck, 1 the crotch, 2.2 the floor. */
  level?: [number, number]
  /** From, to around the limb, 0 the front and 0.25 the person's left. `[0.9, 0.1]` is the front. */
  around?: [number, number]
  /** From, to in metres over the bare sole. */
  height?: [number, number]
}

/** What every piece says of itself. Pieces are built in their order, and each lies over the ones before it. */
interface Stuff {
  color: Color
  /** Default `cloth`. */
  material?: MaterialKind
  /** It hangs from the trunk instead of following it. Left out: it follows the skin. */
  falls?: Falls
}

/** How cloth falls from chest, belly and shoulder blades. */
export interface Falls {
  /** 0 it clings to the trunk, 1 it falls freely from what stands out furthest. */
  share: number
  /** The level (as `Region.level`) at which it is gathered to the body again: where a shirt is tucked in. */
  until?: number
}

/**
 * How a garment is cut around the neck. Lengths are shares of the neck's own: its radius for `wide`, its length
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
  /** A square front cutout: half-width in neck radii (`wide`) and depth below the neck's base in neck lengths (`deep`). */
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

/** A ring of free cloth: its `level` (as `Region.level`) and how far from the body it hangs, in metres. */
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
   * More room: nothing at the start of a region's `along`, `level` or `height` (one of them), `out` metres more at its end
   * and beyond; without any, all of the limb gets it. `around` limits which side does.
   */
  ease?: { in: Region; out: number }[]
  /** How often the cloth is smoothed: it then spans hollows instead of clinging. */
  smooth?: number
  /** Metres that its edges are turned in, towards the skin. */
  rim?: number
  /** `all`: it hides the skin and the garments under it; regions: only there; left out: nothing. */
  covers?: 'all' | Region[]
  /** Free cloth that falls from its lowest edge (the largest `level` it is cut at), ring by ring. */
  hang?: Ring[]
  /** The free cloth is a tail: only its front goes forward with the legs, the rest hangs. Without, one sits on it. */
  tail?: boolean
}

/** What a shoe stands on, under one foot. The person stands `height` higher. */
export interface Sole extends Stuff {
  type: 'sole'
  side: Side
  /** Metres of sole under the bare foot. */
  height: number
  /** Metres over the bare sole up to which the foot is inside it. */
  welt: number
  /** Metres over the skin, as the shoe's own `out`. */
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

export type Piece = Cut | Sole | Solid
