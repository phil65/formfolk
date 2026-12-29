/**
 * A figure as plain data, before it has any vertex: a few proportions, a head with a face, a trunk, and parts made of
 * a few kinds of forms. Everything here goes through JSON.
 *
 * Metres and degrees, barefoot on the floor: x to the person's left, y up, z to the front. Arms point 45° down in this
 * pose. Every size goes from edge to edge.
 */
import type { ShapeName } from '../model/names.js'
import type { JointName, MaterialKind, MeasureName, Vec3 } from '../figure/types.js'
import type { Color } from '../person/types.js'

export interface Draft {
  /** Which look made it, with a number that goes up when it changes: `puppet-1`. It becomes `Figure.model`. */
  id: string
  /** Floor to crown, barefoot. */
  height: number
  /** What it stands on: drawn below 0, down to `-sole`; the finished figure is that much higher. */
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
    /** A ring of colour around the pupil; needs `white`. */
    iris?: Color
    /** Lids that come over it, and the line at the upper one. Without lids the eye itself gets flat when it closes. */
    lids?: Color
    lash?: Color
    /** A small light in the pupil. Left out: `white`, and none in a dot. */
    light?: Color
    /** Rectangles instead of round pieces. */
    square?: boolean
  }
  /** `square`: a bar instead of a bow. */
  brows?: {
    at: FacePoint
    size: readonly [wide: number, thick: number]
    tilt?: number
    color: Color
    square?: boolean
  }
  /** `y`: its middle. It gets wider and deeper to its tip. */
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
 * What a form hangs on. `trunk`: hips and spine by height. `cloth`: the trunk, and below the hips free cloth over the legs,
 * on which one sits. `tail`: the same, but only its front goes with the legs, its sides and back hang from the hips: a coat.
 * `stops`: places along an axis, each with what it hangs on, and between them it goes over from one to the other.
 */
export type On =
  | Joints
  | 'trunk'
  | 'cloth'
  | 'tail'
  | { axis: 'x' | 'y' | 'z'; stops: readonly (readonly [number, Joints])[] }

/**
 * What a form is measured from. A joint: then x, y and z are from there, and on an arm or a hand they are those of an
 * arm that hangs straight down. A place between two joints, `share` of the way from the first to the second, with the axes
 * of the first. A place on the head: `turn` degrees to the left of its front, `high` from -1 to 1, `over` metres off the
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
  /** `tip`: 0 the outline lies level, 90 it stands up and looks to the front. */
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
  /** How wide and how deep it is at its upper end; `size` is then that of its lower one. */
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
  /** Open in front, that many degrees wide at the hem. It then hangs as a `tail` unless `on` says otherwise. */
  gap?: number
  /** It closes with the trunk instead, as the seat of trousers does. */
  closed?: boolean
}

/** A flat piece laid on the front of the trunk or on the face: a collar, a button, a cheek. */
export interface FlatForm extends Omit<Common, 'base'> {
  kind: 'flat'
  /** `trunk`: metres, y over the floor. `face`: as in `FaceDraft`. */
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
export type FormKind = Form['kind']
