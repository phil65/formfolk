/** `#rrggbb`. */
export type Color = string
export type Walk = 'calm' | 'lively' | 'tired' | 'proud'
/** The kinds of figures formfolk builds by itself. */
export type LookName = 'natural' | 'puppet'
/** A program that draws people another way: a file that whoever shows the person runs (`docs/figures.md`). */
export type FigureFile = `${string}.figure.ts`
/** A program that draws one garment: a file that whoever shows the person runs (`docs/wear.md`). */
export type WearFile = `${string}.wear.ts`
/** What such a program is told besides the person: its own options, each by its name. */
export type LookValues = Record<string, string | number | boolean>
/** What kind of figure a person becomes. */
export type Look = LookName | FigureFile | { from: FigureFile; values?: LookValues }

/** A person as text. Everything is optional: `{}` is the average person in plain clothes. */
export interface Person {
  /** 0 or left out: a trial that promises nothing, another release may grow another person. */
  version?: 0
  name?: string
  /**
   * Another person: what `body` and `face` leave open follows from it. Any whole number, 0 is one like any other.
   * Left out: the most likely person. `body.seed` and `face.seed` say otherwise for their part.
   */
  seed?: number
  /**
   * `natural`, the default: a body grown from its measures. `puppet` (experimental): a simple round figure with a large
   * head and a small body, which needs no body file. `blocks.figure.ts` (experimental): drawn by that program, which a
   * host runs; `{ from: blocks.figure.ts, values: { edge: 0.3 } }` sets options of it.
   */
  look?: Look
  body?: Body
  face?: Face
  /** How far from a real person's proportions. Left out: natural. */
  style?: Style
  skin?: { color?: Color; blush?: number }
  /** Left out: a short crop. `{ style: bald }`: none. */
  hair?: Hair
  /** From the inside out. Left out: shirt, trousers and shoes. `[]`: nothing. */
  wear?: Garment[]
  /** How they walk and stand; default `calm`. */
  manner?: Walk
}

/** In metres, bare feet, all optional: what is missing follows from the others. */
export interface Body {
  /** What the missing measures lean to. Default `person`, the average of all. */
  build?: 'person' | 'woman' | 'man'
  height?: number
  chest?: number
  underbust?: number
  waist?: number
  hip?: number
  neck?: number
  /** Outer breadth, across the upper arms. */
  shoulders?: number
  upperArm?: number
  thigh?: number
  /** Shoulder to wrist, along the bones. */
  arm?: number
  /** Crotch to floor. */
  inseam?: number
  /** Another person with the same measures. Any whole number; left out: the person's `seed`, or the most likely one. */
  seed?: number
}

/** Each from -3 to 3: 0 is the average, 1 more than about 84 in 100 people have. */
export interface Face {
  shape?: { width?: number; length?: number; depth?: number }
  /** `chin`: how far it stands out; `height`: from mouth to chin. */
  jaw?: { width?: number; chin?: number; height?: number }
  cheeks?: { width?: number; full?: number }
  nose?: { length?: number; width?: number; depth?: number }
  mouth?: { width?: number; full?: number; color?: Color }
  /** `tilt` above 0: the outer corners are higher. */
  eyes?: { size?: number; apart?: number; tilt?: number; color?: Color }
  brows?: { height?: number; thick?: number; color?: Color }
  ears?: { size?: number }
  /** Another face with the same fields; left out: the person's `seed`, or the most likely one. */
  seed?: number
}

/**
 * Proportions as a drawing has them, each a factor on what the body would have: 1 is natural.
 * `{ head: 1.3, eyes: 1.5 }` is a cartoon; measures in `body` still hold for the body.
 */
export interface Style {
  /** Size of the head against the body. */
  head?: number
  /** Size of the eyes in the face. */
  eyes?: number
  hands?: number
  feet?: number
  /** 0 keeps every feature of the face, 1 leaves the average face: a simpler, calmer face. */
  plain?: number
}

export interface Hair {
  /** Left out: a short crop. */
  style?: 'bald' | 'buzz' | 'crop' | 'side' | 'bob' | 'long' | 'bun' | 'ponytail' | 'curls'
  /** 0 to 1, of what the style allows. */
  length?: number
  /** 0 to 1. */
  volume?: number
  part?: 'left' | 'middle' | 'right'
  color?: Color
}

export type Neck = 'crew' | 'v' | 'scoop' | 'square' | 'boat' | 'collar' | 'roll'
export type BuiltInGarment = Top | Bottom | Dress | Shoes
export type Garment = BuiltInGarment | CustomGarment
interface Cloth {
  color?: Color
  /** 0 tight, 1 loose; default 0.3. */
  fit?: number
}
export interface Top extends Cloth {
  kind: 'shirt' | 'sweater' | 'jacket' | 'coat'
  /** 0 at the shoulder, 0.5 the elbow, 1 the wrist. */
  sleeves?: number
  /** 0 at the ribs, 0.5 the hip, 1 the middle of the thigh (coat: 0 hip, 0.5 knee, 1 ankle). */
  length?: number
  neck?: Neck
  /** Jackets and coats only. */
  open?: boolean
}
export interface Bottom extends Cloth {
  kind: 'trousers' | 'skirt'
  /** 0 at the hip, 0.5 the knee, 1 the ankle. */
  length?: number
  /** 0 to 1. */
  flare?: number
  /** Skirts only: 0 smooth, 1 deep crisp pleats. */
  pleats?: number
}
export interface Dress extends Cloth {
  kind: 'dress'
  /** 0 at the shoulder, 0.5 the elbow, 1 the wrist. */
  sleeves?: number
  /** 0 at the hip, 0.5 the knee, 1 the ankle. */
  length?: number
  neck?: Neck
  /** 0 to 1. */
  flare?: number
  /** 0 smooth, 1 deep crisp pleats. */
  pleats?: number
  /** Optional waist belt color. */
  belt?: Color
}
export interface Shoes {
  kind: 'shoes' | 'boots' | 'sandals'
  color?: Color
  soleColor?: Color
  /** Metres; default 0.025. */
  soleHeight?: number
  /** Boots: 0 the ankle, 1 the knee. */
  shaft?: number
}
export interface CustomGarment extends Cloth {
  kind: 'custom'
  /** The garment program file, e.g. `cape.wear.ts` (`docs/wear.md`). */
  from: WearFile
  /** Options of the garment program by their names. */
  values?: LookValues
}

export type Build = NonNullable<Body['build']>
export type HairStyle = NonNullable<Hair['style']>
export type GarmentKind = BuiltInGarment['kind']
/** A measure of the body, in metres. */
export type MeasureName = Exclude<keyof Body, 'build' | 'seed'>
