import type { Walk } from '../person/types.js'

/** How fast somebody goes. A host's animals call it the same (`walk`, `trot`, `gallop` there). */
export type Gait = 'stroll' | 'walk' | 'hurry' | 'run'

export interface GaitShape {
  /** Speed against a plain walk. */
  speed: number
  /**
   * When a foot's heel leaves the floor, its toes leave it, its heel lands and it stands flat again: where the hips
   * are then, in step lengths before the place the foot lands on. Toes that leave before the other heel lands: a run.
   */
  phases: readonly [number, number, number, number]
  /** Degrees the foot is tipped when the toes push off, and when the heel lands. */
  off: number
  strike: number
  /** Metres the ankle is lifted on its way, for a leg of 0.8 m. */
  lift: number
  /** Metres each foot is set beside the way. */
  width: number
  /** Degrees the body leans forward at full speed. */
  lean: number
  /** How far the arms swing against a walk's, and degrees the elbows are bent more. */
  swing: number
  elbow: number
  /** Metres the hips are lower than standing, and how far they go down on each landing and up in each flight. */
  crouch: number
  dip: number
  hop: number
  /** How far the hands close, 0 to 1. */
  fist: number
}

export const GAITS: Record<Gait, GaitShape> = {
  stroll: {
    ...{ speed: 0.7, phases: [-1.92, -1.3, -0.5, -0.32], off: 48, strike: 10, lift: 0.03, width: 0.075 },
    ...{ lean: 1, swing: 0.8, elbow: 0, crouch: 0, dip: 0, hop: 0, fist: 0 },
  },
  walk: {
    ...{ speed: 1, phases: [-1.95, -1.33, -0.5, -0.3], off: 58, strike: 15, lift: 0.04, width: 0.065 },
    ...{ lean: 3, swing: 1, elbow: 4, crouch: 0, dip: 0, hop: 0, fist: 0 },
  },
  hurry: {
    ...{ speed: 1.35, phases: [-1.96, -1.36, -0.48, -0.3], off: 62, strike: 18, lift: 0.05, width: 0.055 },
    ...{ lean: 6, swing: 1.25, elbow: 28, crouch: 0.01, dip: 0, hop: 0, fist: 0.2 },
  },
  run: {
    ...{ speed: 2.2, phases: [-2, -1.62, -0.3, -0.2], off: 66, strike: 0, lift: 0.2, width: 0.03 },
    ...{ lean: 11, swing: 1.7, elbow: 70, crouch: 0.035, dip: 0.03, hop: 0.04, fist: 0.6 },
  },
}

/** How a manner shows: in the walk, in how somebody stands, and in how restless they are. */
export interface MannerShape {
  /** Against a calm person's: speed, length of a step, swing of the arms, lift of the feet. */
  speed: number
  step: number
  swing: number
  lift: number
  /** Degrees the back is bent forward, the head is held down and the shoulders are pulled back. */
  back: number
  head: number
  shoulders: number
  /** Metres the hips hang lower. */
  sag: number
  /** Seconds a breath takes, between two shifts of weight and between two blinks; how far glances go. */
  breath: number
  shift: number
  blink: number
  restless: number
}

export const MANNERS: Record<Walk, MannerShape> = {
  calm: {
    ...{ speed: 1, step: 1, swing: 1, lift: 1, back: 0, head: 0, shoulders: 0, sag: 0 },
    ...{ breath: 4.2, shift: 9, blink: 3.6, restless: 1 },
  },
  lively: {
    ...{ speed: 1.12, step: 1.04, swing: 1.4, lift: 1.5, back: -1, head: -3, shoulders: 2, sag: 0 },
    ...{ breath: 3.3, shift: 5, blink: 3, restless: 1.7 },
  },
  tired: {
    ...{ speed: 0.78, step: 0.86, swing: 0.5, lift: 0.55, back: 9, head: 10, shoulders: -7, sag: 0.012 },
    ...{ breath: 5.2, shift: 13, blink: 2.6, restless: 0.5 },
  },
  proud: {
    ...{ speed: 0.95, step: 1.08, swing: 1.15, lift: 1.1, back: -5, head: -6, shoulders: 7, sag: 0 },
    ...{ breath: 4.5, shift: 12, blink: 4.2, restless: 0.6 },
  },
}
