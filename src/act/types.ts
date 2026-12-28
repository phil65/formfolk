import type { Vec3 } from '../figure/types.js'
import type { Walk } from '../person/types.js'

/** A place, or where something is at a second. */
export type Where = Vec3 | ((t: number) => Vec3)

/** A direction instead of a place: degrees around (0 looks along +z, positive turns to +x) and degrees upwards. */
export interface Direction {
  facing: number
  up?: number
}

export interface Span {
  /** The second it begins. */
  at: number
  /** The second it ends; without, it stays. */
  until?: number
}

/** Something to sit on. */
export interface Seat {
  /** The middle of where one sits; its height is the seat's. */
  at: Vec3
  /** Where somebody who sits on it looks, in degrees. */
  facing: number
}

export interface ActorOptions {
  /** Where they stand at first; default the origin. */
  at?: Vec3
  /** Degrees: 0 looks along +z, positive turns to +x. */
  facing?: number
  /** Height of the floor at a place; default 0 everywhere. */
  ground?: (x: number, z: number) => number
  /** For blinks, glances and shifts of weight; default from the figure's name. */
  seed?: number | string
  /** Breath, blinks, glances, shifting weight; default true. */
  idle?: boolean
  /** How they move; default the figure's. */
  manner?: Walk
}
