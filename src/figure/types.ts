import type { GroupName, JointName, LimbName, MeasureName } from '../model/names.js'
import type { Walk } from '../person/types.js'

export type Vec3 = readonly [number, number, number]
/** x, y, z, w. */
export type Quat = readonly [number, number, number, number]

/** A person grown from their text: what a stage needs to draw and move them, and nothing of the model. */
export interface Figure {
  name?: string
  /** Id of the model it was built from. */
  model: string
  measures: FigureMeasures
  manner: Walk
  skeleton: Skeleton
  parts: Part[]
}

/** Every measure of `Body` in metres, as the body came out, and where the eyes and the soles are. */
export type FigureMeasures = Record<MeasureName, number> & {
  /** Height of the eyes over the floor, as the figure stands: with its style and its soles. */
  eyeHeight: number
  /** What it stands on, 0 for bare feet. */
  soleHeight: number
  /**
   * From the joints of the hips down to a seat under them, when the thighs lie level on it: as thick as thigh and
   * trousers are below the joint. Without it an actor takes that of a grown person with legs as long.
   */
  seat?: number
}

export interface Skeleton {
  /** The 64 joints that are turned, parents first. `rest`: place in the A-pose, model axes, on its soles. */
  joints: { name: JointName; parent: number; rest: Vec3; axis: Vec3 }[]
  /**
   * The joints that move vertices: the body's 88 (design §4), then those of free cloth, if somebody wears any.
   * `driver` -1: it follows its joint and nothing else.
   */
  skinning: SkinJoint[]
}

export interface SkinJoint {
  follows: number
  driver: number
  fraction: number
  /** It is a joint of free cloth: it is carried by `follows` and turns as this says. */
  drape?: Drape
}

/**
 * How a joint of free cloth turns (design §8): as the line that is furthest out towards `toward`, so cloth lies over
 * whichever leg pushes it out there, and shorter along it when that line is (a bent leg, from hip to ankle). Lines
 * that are about as far out share it. Nothing here depends on an earlier pose.
 */
export interface Drape {
  /** Where it turns, in the A-pose. */
  rest: Vec3
  /** A level direction, in the axes of the joint it follows. */
  toward: Vec3
  /** What can push the cloth: thighs and shins, or the straight line from a hip to its ankle. */
  lines: DrapeLine[]
  /** The skinning joint it hangs on, which carries the place where it turns; -1: the joint it follows does. */
  on: number
  /** A level direction it never leans towards: a tail hangs when the legs go forward, a skirt goes with them. */
  never?: Vec3
  /**
   * How far from the joint cloth still is once the legs lie level, to its side and to its front or back, as shares: a wide
   * skirt lies down on a lap instead of standing off it. `up`: how far all of it comes to the front then, in metres (its back: below 0),
   * so that a cone can lie nearly flat and still over the leg. Without `lies` it stays as wide as it is.
   */
  lies?: readonly [across: number, out: number, up: number]
}

/** A line between two joints. The cloth turns as it is swung from where it is in the A-pose. */
export interface DrapeLine {
  from: number
  to: number
  /** The joint that says how far out the line is. */
  by: number
  /** Metres it has to be further out than the others before it counts as much as they do. */
  less: number
}

export type MaterialKind = 'skin' | 'eye' | 'tooth' | 'cloth' | 'hair' | 'leather'

export interface Part {
  /** skin, eyes, teeth, tongue, hair, brows, lashes, or the garment's kind. */
  name: string
  material: { kind: MaterialKind; roughness: number; doubleSided?: boolean }
  /** x, y, z in the A-pose. */
  positions: Float32Array
  normals: Float32Array
  /** sRGB, three per vertex. */
  colors: Uint8Array
  /** Four per vertex, into `skeleton.skinning`. */
  joints: Uint8Array
  /** Four per vertex, sum 255. */
  weights: Uint8Array
  index: Uint32Array
  /** How many of its vertices, the first ones, the face shapes move. */
  moving: number
  /** What each face shape does to this part: metres for an amount of 1. Shapes that do nothing are left out. */
  shapes: { shape: number; vertices: Uint16Array; deltas: Float32Array }[]
}

/** Where every joint is turned to, and the face. */
export interface Pose {
  /** Of the hips. */
  root: Vec3
  /** 64 quaternions, relative to the A-pose, in model axes under the parent (design §4: R_j). */
  turns: Float32Array
  /** Amounts of the 68 shapes, 0 to 1. */
  shapes: Float32Array
}

/**
 * The grown body as the makers of clothes and hair need it: the bare skin in the A-pose with, for every vertex, where
 * on the body it is. Everything here is of the skin alone and in its order; `docs/internals.md` says how to use it.
 */
export interface BodyFacts {
  /** x, y, z of each skin vertex, feet on the floor at y = 0. */
  positions: Float32Array
  normals: Float32Array
  /** The skin's triangles. */
  index: Uint32Array
  /** Four joints per vertex into `skeleton.skinning`, and their weights (sum 255). */
  joints: Uint8Array
  weights: Uint8Array
  /** Which limb a vertex belongs to: an index into `LIMBS`. */
  limb: Uint8Array
  /**
   * 0 to 1 down its limb. Torso: neck's base to crotch. Arm: shoulder 0, elbow 0.5, wrist 1. Leg: hip joint 0, knee 0.5,
   * ankle 1. Hand: wrist to fingertips. Foot: heel to toes. Neck: head's joint down to its base. Head: crown down to
   * the head's joint.
   */
  along: Float32Array
  /** 0 to 1 around its limb: 0 at the front, 0.25 the person's left, 0.5 the back (a foot: 0 on top). */
  around: Float32Array
  /** 1 for the vertices of a region, by its name: `scalp`, `ears`, `upper_lip`, … */
  groups: Record<GroupName, Uint8Array>
  /** Named places on the skin: `crown`, `hairline`, `occiput`, `ear_left_top`, `f0` to `f67` (the face's 68), … */
  landmarks: Record<string, Vec3>
  moving: number
  shapes: Part['shapes']
  skeleton: Skeleton
  measures: FigureMeasures
  /** How much larger than natural the style made the body at each vertex: thicknesses in the face follow it. */
  scale: Float32Array
}

export type { GroupName, JointName, LimbName, MeasureName }
