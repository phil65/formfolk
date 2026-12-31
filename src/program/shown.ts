/** Written by `bun scripts/format.ts` from the files themselves: what `figureGuide` shows of them. */

/** `src/draft/types.ts`. */
export const DRAFT_TYPES = `export interface Draft {
  /** Which look made it, with a number that goes up when it changes: \`puppet-1\`. It becomes \`Figure.model\`. */
  id: string
  /** Floor to crown, barefoot. */
  height: number
  /** What it stands on: drawn below 0, down to \`-sole\`; the finished figure is that much higher. */
  sole?: number
  bones?: BonesDraft
  head: HeadDraft
  face?: FaceDraft
  /** The body from the shoulders to the crotch, where cloth and flat pieces lie on it. A figure may be without. */
  trunk?: TrunkDraft
  /** The first one is the body's own: the head, the nose and the trunk are drawn into it. */
  parts: PartDraft[]
  /** Measures that the look knows better than what is worked out from the forms. */
  measures?: Partial<Record<MeasureName | 'seat', number>>
}

/** The proportions the 64 joints are laid by. What is left out is that of a grown person as tall. */
export interface BonesDraft {
  /** Height of the hip joints, and how far they are apart. */
  hip?: number
  hipWidth?: number
  /** Height of the top of the trunk: the neck begins there, the arms a little below. How far the arms' joints are apart. */
  shoulder?: number
  shoulderWidth?: number
  /** From the shoulder's joint to the wrist. */
  arm?: number
  /** From the wrist to where the fingers begin. */
  hand?: number
  /** Height of the ankles. */
  ankle?: number
  /** From the ankle to the joint of the toes. An actor rolls the foot 0.4 of it behind the ankle and 1.45 before it. */
  foot?: number
  /** Joints that are somewhere else than these put them. The left one of a pair moves the right one too. */
  places?: Partial<Record<JointName, Vec3>>
}

/** An egg, or a box with round edges. The face lies on its front, hair on all of it. */
export interface HeadDraft {
  kind?: 'egg' | 'box'
  /** Height of its middle. Left out: its crown is at the figure's height. */
  middle?: number
  wide: number
  tall: number
  deep: number
  /** An egg's: how much fuller it is below the middle than above, from -0.1 to 0.2. */
  cheeks?: number
  /** A box's: the radius of its edges. */
  round?: number
  color: Color
}

/** A bell that closes at both ends. */
export interface TrunkDraft {
  /** Height of its upper end, that of the shoulders; and of its lower one, the crotch. */
  top?: number
  bottom?: number
  /** How wide it is at a height. */
  wide: Curve
  /** Its depth as a share of its width. */
  deep?: number
  /** Over how many metres it closes at the top and at the bottom. */
  round?: readonly [top: number, bottom: number]
  /** 0.05 an oval, 0.4 almost a rectangle: for a trunk that is a block. */
  square?: number
  /** Left out: it is not drawn, and only there for cloth and flat pieces to lie on. */
  color?: Color
}

/** Where things are in the face: x and y from the middle of the head, 1 is the crown, -1 the chin. Sizes are in the same. */
export type FacePoint = readonly [x: number, y: number]

/** What there is in the face and how large. How it moves for the face shapes of an actor is not said: it just does. */
export interface FaceDraft {
  eyes?: {
    /** The left one; the right one mirrors it. */
    at: FacePoint
    size: readonly [wide: number, tall: number]
    /** How much higher its outer corner is, as a slope. */
    tilt?: number
    /** Of the pupil: alone it is a dot that slides over the face. */
    color?: Color
    /** An eyeball that the pupil slides over, and its edge. */
    white?: Color
    rim?: Color
    /** A ring of colour around the pupil; needs \`white\`. */
    iris?: Color
    /** Lids that come over it, and the line at the upper one. Without lids the eye itself gets flat when it closes. */
    lids?: Color
    lash?: Color
    /** A small light in the pupil. Left out: \`white\`, and none in a dot. */
    light?: Color
    /** Rectangles instead of round pieces. */
    square?: boolean
  }
  /** \`square\`: a bar instead of a bow. */
  brows?: {
    at: FacePoint
    size: readonly [wide: number, thick: number]
    tilt?: number
    color: Color
    square?: boolean
  }
  /** \`y\`: its middle. It gets wider and deeper to its tip. */
  nose?: { y: number; wide: number; long: number; deep: number; color: Color }
  mouth?: {
    y: number
    wide: number
    /** How thick each lip is; a line is a mouth with thin lips. */
    lips: number
    color: Color
    /** What shows when it opens; without a colour there are no teeth or no tongue. */
    inside?: Color
    teeth?: Color
    tongue?: Color
    /** With corners instead of bows. */
    square?: boolean
  }
}

export interface PartDraft {
  /** skin, hair, or what is worn: a stage finds a part by its name. */
  name: string
  material: MaterialKind
  /** 0 a mirror, 1 chalk. Left out: that of the material. */
  roughness?: number
  forms: Form[]
}

/** A number, or one that changes from point to point; between them it goes straight, or slow at each end. */
export type Curve = number | CurvePoints | { eased: CurvePoints }
export type CurvePoints = readonly (readonly [at: number, value: number])[]

/** One joint, or several with their shares. */
export type Joints = JointName | Partial<Record<JointName, number>>
/**
 * What a form hangs on. \`trunk\`: hips and spine by height. \`cloth\`: the trunk, and below the hips free cloth over the legs,
 * on which one sits. \`tail\`: the same, but only its front goes with the legs, its sides and back hang from the hips: a coat.
 * \`stops\`: places along an axis, each with what it hangs on, and between them it goes over from one to the other.
 */
export type On =
  | Joints
  | 'trunk'
  | 'cloth'
  | 'tail'
  | { axis: 'x' | 'y' | 'z'; stops: readonly (readonly [number, Joints])[] }

/**
 * What a form is measured from. A joint: then x, y and z are from there, and on an arm or a hand they are those of an
 * arm that hangs straight down. A place between two joints, \`share\` of the way from the first to the second, with the axes
 * of the first. A place on the head: \`turn\` degrees to the left of its front, \`high\` from -1 to 1, \`over\` metres off the
 * surface.
 */
export type Base =
  | JointName
  | { between: readonly [JointName, JointName]; share: number }
  | { turn: number; high: number; over?: number }

/** What a face shape does to a form: slides it, scales and turns it about its middle. */
export interface Move {
  by?: Vec3
  size?: Vec3
  turn?: Vec3
}

interface Common {
  color: Color
  /** Left out: the floor under the middle of the figure. */
  base?: Base
  /**
   * Left out: the joint of its base, the head for what is on the head, else the trunk. Between two joints: the first where
   * the second hangs on it (a forearm), else both by their share.
   */
  on?: On
  /** The same again on the other side: x, left and right are swapped. */
  both?: boolean
  moves?: Partial<Record<ShapeName, Move>>
}

/** A skin over outlines, one after the other: a shoe, a mitten, a tail. */
export interface RingsForm extends Common {
  kind: 'rings'
  /** \`tip\`: 0 the outline lies level, 90 it stands up and looks to the front. */
  rings: readonly { at: Vec3; wide: number; deep: number; tip?: number }[]
  /** 0 an ellipse, 0.1 one with fuller corners. */
  square?: number
  /** How many corners an outline has. */
  sides?: number
}

export interface BallForm extends Common {
  kind: 'ball'
  at?: Vec3
  size: Vec3
  /** Degrees about x, then y, then z. */
  turn?: Vec3
  sides?: number
}

export interface BoxForm extends Common {
  kind: 'box'
  at?: Vec3
  size: Vec3
  /** How wide and how deep it is at its upper end; \`size\` is then that of its lower one. */
  top?: readonly [wide: number, deep: number]
  turn?: Vec3
  /** The radius of its edges. */
  round?: number
  /** Into how many strips a round edge is cut: 1 a bevel. Fewer are fewer vertices. Left out: 8. */
  steps?: 1 | 2 | 4 | 8
}

/** A place of a line: metres from the base of the line, or from one of its own, with what it hangs on. */
export type LinePoint = Vec3 | { at?: Vec3; base?: Base; on?: On }

/** A line through free points with round ends: a limb of a stick figure, a lock, a strap, a tail. */
export interface LineForm extends Common {
  kind: 'line'
  /** Each follows what it hangs on, so the line bends with the body. */
  points: readonly LinePoint[]
  /** Its diameter, from 0 at the first point to 1 at the last, all stretches counted alike. */
  thick: Curve
  /** With a corner at each point. Left out: a curve through them. */
  straight?: boolean
  sides?: number
}

/** A limb or a sleeve: round, from joint to joint, bending where they do. */
export interface TubeForm extends Omit<Common, 'base' | 'on'> {
  kind: 'tube'
  joints: readonly JointName[]
  /** Its diameter, from 0 at the first joint to 1 at the last, all bones counted alike. */
  thick: Curve
  /** Where it begins and ends on that way. One that begins at 0 has a round end there. */
  from?: number
  to?: number
  /** A round end at the last joint too. */
  round?: boolean
  sides?: number
}

/** A sheet around the trunk, hanging straight down below the hips: a shirt, a skirt. */
export interface ClothForm extends Omit<Common, 'base' | 'both'> {
  kind: 'cloth'
  /** Heights of its upper and its lower edge. */
  from: number
  to: number
  /** How far off the trunk it is at a height. */
  out: Curve
  /** Open in front, that many degrees wide at the hem. It then hangs as a \`tail\` unless \`on\` says otherwise. */
  gap?: number
  /** It closes with the trunk instead, as the seat of trousers does. */
  closed?: boolean
}

/** A flat piece laid on the front of the trunk or on the face: a collar, a button, a cheek. */
export interface FlatForm extends Omit<Common, 'base'> {
  kind: 'flat'
  /** \`trunk\`: metres, y over the floor. \`face\`: as in \`FaceDraft\`. */
  lies: 'trunk' | 'face'
  /** Four corners, one after the other around it, as seen from the front; two in the same place make a triangle. */
  corners?: readonly (readonly [number, number])[]
  /** Or a round piece. */
  at?: readonly [number, number]
  size?: readonly [number, number]
  /** How far off the trunk the cloth is that it lies on. */
  out?: Curve
  /** How thick it is over that. */
  over?: number
}

/** Hair as a cap over the head, or a hat: cut along a line, thick or thin. */
export interface CapForm extends Omit<Common, 'base' | 'both'> {
  kind: 'cap'
  /** How low it comes by degrees to the left of the front: 1 the crown, -1 the chin. From 0 on it holds for both sides. */
  line: Curve
  /** Halves of the head's height; or rows from low to high, each a height with how thick it is there, by degrees. */
  thick: number | readonly (readonly [high: number, thick: Curve])[]
  /** Below this height it hangs straight down instead of following the head. */
  hangs?: number
}

export type Form = RingsForm | BallForm | BoxForm | LineForm | TubeForm | ClothForm | FlatForm | CapForm
export type FormKind = Form['kind']`

/** `src/program/types.ts`, and what it takes from `src/person/types.ts`. */
export const PROGRAM_TYPES = `/** A person as a program hears them: every field is there, with the usual value where the text says nothing. */
export interface HeardPerson {
  /** '' for somebody without one. */
  name: string
  /** 0 for somebody without one. Dice know it already. */
  seed: number
  build: 'person' | 'woman' | 'man'
  /** Metres, barefoot: 1 (a child) to 2.4. */
  height: number
  /**
   * Metres, girths all around: \`body.waist / person.height\` says who is stout. What the text leaves out is that of an
   * average body of this build and height, stouter or slimmer when another girth of theirs is.
   */
  body: Record<MeasureName, number>
  /** Numbers from -3 to 3: 0 is the average, 1 clearly more than usual, 2 striking. */
  face: {
    shape: { width: number; length: number; depth: number }
    /** \`chin\`: how far it stands out; \`height\`: from mouth to chin. */
    jaw: { width: number; chin: number; height: number }
    cheeks: { width: number; full: number }
    nose: { length: number; width: number; depth: number }
    mouth: { width: number; full: number; color: Color }
    /** \`tilt\` above 0: the outer corners are higher. \`color\`: the iris. */
    eyes: { size: number; apart: number; tilt: number; color: Color }
    brows: { height: number; thick: number; color: Color }
    ears: { size: number }
  }
  /** Factors on what your kind has: head 1.3 is a head larger by 0.3. \`plain\`: 0 to 1, a face with less in it. */
  style: { head: number; eyes: number; hands: number; feet: number; plain: number }
  /** \`blush\`: 0 to 1, how red the cheeks are. */
  skin: { color: Color; blush: number }
  /** \`length\` and \`volume\` from 0 to 1. A bald head has a style, \`bald\`, and the rest means nothing. */
  hair: Required<Hair>
  /** From the inside out; \`[]\` is nothing at all. At most one of each kind, one on the legs, one on the feet. */
  wear: HeardGarment[]
  manner: Walk
  /**
   * The fields that the text itself says: \`['name', 'body.height', 'face.nose.width', 'wear', 'wear[0].kind']\`. All others
   * are filled in, and dice may move those a little.
   */
  given: string[]
}
/** \`fit\`: 0 tight, 1 loose. */
export type HeardGarment = HeardTop | HeardBottom | HeardDress | HeardShoes | HeardCustom
/** One type for each kind: after \`one.kind === 'boots'\` it is known. */
type EachKind<G extends { kind: string }> = { [K in G['kind']]: Required<G> & { kind: K } }[G['kind']]
/**
 * A shirt, sweater, jacket or coat. \`sleeves\`: 0 at the shoulder, 0.5 the elbow, 1 the wrist. \`length\`: 0 at the ribs, 0.5 the
 * hip, 1 the middle of the thigh (coat: 0 hip, 0.5 knee, 1 ankle). \`neck\`: crew, v, scoop, square, boat, collar or roll. \`open\`: a jacket or coat worn open.
 */
export type HeardTop = EachKind<Top>
/** Trousers or a skirt. \`length\`: 0 at the hip, 0.5 the knee, 1 the ankle. \`flare\`: 0 to 1, wider downwards. \`pleats\`: 0 to 1. */
export type HeardBottom = EachKind<Bottom>
/** A dress: bodice and skirt. \`belt\`: \`#rrggbb\`, or \`''\` when none. */
export type HeardDress = Required<Omit<Dress, 'belt'>> & { belt: Color }
/** Shoes, boots or sandals. \`soleHeight\`: metres. \`shaft\`: of boots, 0 ends at the ankle, 1 at the knee; 0 for others. */
export type HeardShoes = EachKind<Shoes>
/** A custom \`.wear.ts\` garment entry. */
export interface HeardCustom {
  kind: 'custom'
  from: WearFile
  color: Color
  fit: number
  values: LookValues
}

/** Chance by name: the same name for the same person is always the same number, so each decision needs one of its own. */
export interface FigureDice {
  between(name: string, from: number, to: number): number
  /** A whole number, both included. */
  whole(name: string, from: number, to: number): number
  pick<T>(name: string, list: readonly T[]): T
  /** True for this share of all people, from 0 to 1. */
  chance(name: string, share: number): boolean
}

/** One thing that can be set, as a small part of JSON Schema. It always has a default. */
export type FigureOption = { title?: string; description?: string } & (
  | { type: 'number' | 'integer'; minimum: number; maximum: number; multipleOf?: number; default: number }
  | { type: 'boolean'; default: boolean }
  /** One of some words. */
  | { type: 'string'; enum: readonly string[]; default: string }
  /** \`#rrggbb\` */
  | { type: 'string'; format: 'color'; default: string }
  /** One of some words, or any color. */
  | { type: 'string'; anyOf: readonly [{ enum: readonly string[] }, { format: 'color' }]; default: string }
)
/** What a program exports as \`options\`: up to 12, each by its name. */
export type FigureOptions = Readonly<Record<string, FigureOption>>
/** What the third argument of a program is, with its options written \`as const\`: \`OptionsOf<typeof options>\`. */
export type OptionsOf<Own extends FigureOptions> = {
  [Name in keyof Own]: Own[Name] extends { type: 'boolean' }
    ? boolean
    : Own[Name] extends { type: 'number' | 'integer' }
      ? number
      : Own[Name] extends { enum: readonly (infer Word)[] }
        ? Word
        : Own[Name] extends { anyOf: readonly [{ enum: readonly (infer Word)[] }, unknown] }
          ? Word | Color
          : Color
}

/** What a file exports as its default: \`export default function figure(person, dice, set)\`. */
export type FigureFunction<Own extends FigureOptions = FigureOptions> = (
  person: HeardPerson,
  dice: FigureDice,
  set: OptionsOf<Own>,
) => Draft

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
  /** The garment program file, e.g. \`cape.wear.ts\` (\`docs/wear.md\`). */
  from: WearFile
  /** Options of the garment program by their names. */
  values?: LookValues
}`

/** `examples/figures/pegs.figure.ts`. */
export const SMALL_PROGRAM = `import type { Draft, FigureDice, Form, HeardPerson, OptionsOf } from 'formfolk'

export const options = {
  belly: { type: 'number', minimum: 0.7, maximum: 1.4, default: 1, description: 'How wide the peg is.' },
  feet: { type: 'boolean', default: true, description: 'Small feet; without them it stands on two sticks.' },
} as const

/** Turned wooden pegs: a round head, a trunk like a bell, limbs as sticks. */
export default function figure(person: HeardPerson, dice: FigureDice, set: OptionsOf<typeof options>): Draft {
  const { height, skin, wear } = person
  // The outermost top is the one that shows.
  const top = wear.findLast((one) => one.kind === 'shirt' || one.kind === 'sweater' || one.kind === 'jacket')
  const skirt = wear.find((one) => one.kind === 'skirt')
  const trousers = wear.find((one) => one.kind === 'trousers')
  const shoes = wear.find((one) => one.kind === 'shoes' || one.kind === 'boots' || one.kind === 'sandals')
  const hip = 0.36 * height
  const shoulder = 0.72 * height
  // Small differences from the measures and from the dice, which the text would have overruled.
  const wide = 0.2 * height * set.belly * (person.body.waist / (0.5 * person.height)) ** 0.7
  const eyes = person.given.includes('face.eyes.apart') ? 0 : dice.between('eyes', -0.03, 0.03)
  const cloth: Form[] = []
  if (skirt)
    cloth.push({
      kind: 'cloth',
      from: hip + 0.05 * height,
      to: hip * (1 - 0.8 * skirt.length),
      out: [
        [0, 0.06 + 0.1 * skirt.flare],
        [hip + 0.05 * height, 0.008],
      ],
      color: skirt.color,
    })
  // A tail: its back hangs over the seat of who sits.
  if (top)
    cloth.push({ kind: 'cloth', from: shoulder, to: hip - 0.03 * height, out: 0.016, on: 'tail', color: top.color })
  const limb = (joint: 'arm' | 'leg', color: string): Form => ({
    ...{ kind: 'line', thick: 0.035 * height, both: true, color },
    points:
      joint === 'arm'
        ? [{ base: 'left_arm' }, { base: 'left_elbow' }, { base: 'left_hand' }]
        : [{ base: 'left_leg' }, { base: 'left_knee' }, { base: 'left_foot' }],
  })
  return {
    ...{ id: 'pegs-1', height, sole: shoes?.soleHeight ?? 0 },
    bones: { hip, shoulder, shoulderWidth: wide + 0.05 * height, hipWidth: 0.5 * wide, arm: 0.27 * height },
    head: { wide: 0.25 * height, tall: 0.27 * height, deep: 0.24 * height, color: skin.color },
    face: {
      eyes: { at: [0.36 + eyes, 0.05], size: [0.13, 0.2], color: '#1c1c1c', light: '#ffffff' },
      brows: { at: [0.36 + eyes, 0.38], size: [0.26, 0.05], color: person.face.brows.color },
      mouth: { y: -0.4, wide: 0.45, lips: 0.02, color: person.face.mouth.color, inside: '#3d1219', tongue: '#d4676a' },
    },
    trunk: {
      wide: [
        [hip, wide],
        [shoulder, 0.7 * wide],
      ],
      color: trousers?.color ?? skin.color,
    },
    parts: [
      { name: 'skin', material: 'skin', forms: [limb('arm', top && top.sleeves > 0.7 ? top.color : skin.color)] },
      {
        ...{ name: 'legs', material: 'cloth' },
        forms: [
          limb('leg', trousers?.color ?? skin.color),
          ...(set.feet
            ? [
                {
                  kind: 'ball',
                  base: 'left_foot',
                  at: [0, -0.02 * height, 0.02 * height],
                  size: [0.05 * height, 0.05 * height, 0.11 * height],
                  both: true,
                  color: shoes?.color ?? skin.color,
                } as const,
              ]
            : []),
        ],
      },
      { name: 'clothes', material: 'cloth', forms: cloth },
      {
        ...{ name: 'hair', material: 'hair' },
        forms:
          person.hair.style === 'bald'
            ? []
            : [
                {
                  kind: 'cap',
                  line: {
                    eased: [
                      [0, 0.5],
                      [90, 0],
                      [180, person.hair.style === 'long' ? -0.9 : -0.5],
                    ],
                  },
                  thick: 0.05 + 0.08 * person.hair.volume,
                  color: person.hair.color,
                },
              ],
      },
    ],
  }
}`
