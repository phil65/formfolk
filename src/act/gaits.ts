import type { Walk } from '../person/types.js'

/** How fast somebody goes. A host's animals call it the same (`walk`, `trot`, `gallop` there). */
export type Gait = 'stroll' | 'walk' | 'hurry' | 'jog' | 'run' | 'sprint'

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
  /**
   * How far the arms swing for the length of the step, degrees the upper arms hang back in the middle of it, degrees the elbows
   * are bent more, and degrees the forearms point inward.
   */
  swing: number
  back: number
  elbow: number
  inward: number
  /** Metres the hips are lower than standing, and a run's way up in each flight and down over each foot. */
  crouch: number
  bounce: number
  /** How straight a leg gets, as a share of its length. */
  reach: number
  /** How far the hands close, 0 to 1. */
  fist: number
}

export const GAITS: Record<Gait, GaitShape> = {
  stroll: {
    ...{ speed: 0.7, phases: [-1.91, -1.36, -0.55, -0.32], off: 48, strike: 14, lift: 0.03, width: 0.075 },
    ...{ lean: 1, swing: 1.5, back: 0, elbow: 0, inward: 0, crouch: 0, bounce: 0, reach: 0.996, fist: 0 },
  },
  walk: {
    ...{ speed: 1, phases: [-1.92, -1.37, -0.55, -0.3], off: 58, strike: 20, lift: 0.04, width: 0.065 },
    ...{ lean: 3, swing: 1.4, back: 0, elbow: 4, inward: 0, crouch: 0, bounce: 0, reach: 0.996, fist: 0 },
  },
  hurry: {
    ...{ speed: 1.35, phases: [-1.92, -1.39, -0.53, -0.3], off: 62, strike: 23, lift: 0.05, width: 0.055 },
    ...{ lean: 6, swing: 1.55, back: 8, elbow: 28, inward: 0, crouch: 0.01, bounce: 0, reach: 0.996, fist: 0.2 },
  },
  jog: {
    ...{ speed: 2.4, phases: [-1.92, -1.6, -0.27, -0.15], off: 60, strike: 6, lift: 0.1, width: 0.03 },
    ...{ lean: 16, swing: 1.9, back: 20, elbow: 78, inward: 22, crouch: 0.036, bounce: 0.03, reach: 0.985, fist: 0.6 },
  },
  run: {
    ...{ speed: 3.8, phases: [-1.92, -1.58, -0.26, -0.15], off: 64, strike: 4, lift: 0.165, width: 0.025 },
    ...{ lean: 18, swing: 2.1, back: 8, elbow: 80, inward: 22, crouch: 0.042, bounce: 0.03, reach: 0.985, fist: 0.6 },
  },
  sprint: {
    ...{ speed: 5.6, phases: [-1.92, -1.55, -0.23, -0.13], off: 68, strike: 2, lift: 0.25, width: 0.02 },
    ...{ lean: 22, swing: 2.4, back: -4, elbow: 80, inward: 18, crouch: 0.045, bounce: 0.025, reach: 0.985, fist: 0.5 },
  },
}

/** Whether both feet are off the ground between two steps: the toes of one leave before the heel of the other lands. */
export const flies = ({ phases }: GaitShape): boolean => 2 + phases[1] < 1 + phases[2]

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
