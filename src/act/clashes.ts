import type { Rig, Side } from './rig.js'
import type { Heard } from './told.js'

/** Something told that moves an arm, and how it is named in a sentence. */
interface Want {
  what: 'gesture' | 'reach' | 'point' | 'pose'
  at: number
  until: number
}

/** What was told for an arm, in the order the body is made: each lies over those before it (`poseOf`). */
function wantsOf({ rig, gestures, reaches, points, poses }: Heard, side: Side): Want[] {
  const { arm, elbow } = rig.arms[side]
  const as = (what: Want['what'], list: readonly { at: number; until: number }[]): Want[] =>
    list.map(({ at, until }) => ({ what, at, until }))
  return [
    ...as(
      'gesture',
      gestures.filter(({ made }) => made.joints.some((joint) => joint === arm || joint === elbow)),
    ),
    ...as(
      'reach',
      reaches.filter((reach) => reach.side() === side),
    ),
    ...as(
      'point',
      points.filter((point) => point.side() === side),
    ),
    ...as('pose', poses),
  ]
}

export interface Clash {
  side: Side
  under: Want
  over: Want
  from: number
  until: number
}

/** Seconds two orders may share an arm: one comes while the other goes. */
const PASSING = 0.3

/**
 * Orders that want the same arm at the same seconds, so that one of them does not show. One without an end that gives
 * way to a later one is meant so: a hand rests somewhere, then points.
 */
export function clashesOf(told: Heard, from: number, until: number): Clash[] {
  return (['left', 'right'] as const).flatMap((side) => {
    const wants = wantsOf(told, side)
    return wants.flatMap((over, i) =>
      wants.slice(0, i).flatMap((under) => {
        if (under.until === Infinity && over.at > under.at) return []
        const both = { from: Math.max(from, over.at, under.at), until: Math.min(until, over.until, under.until) }
        return both.until - both.from > PASSING ? [{ side, under, over, ...both }] : []
      }),
    )
  })
}

/** Whether something else lies over a reach at a second: where the hand is then is not the reach's doing. */
export const covered = (told: Heard, side: Side, reach: Heard['reaches'][number], t: number): boolean => {
  const holds = (one: { at: number; until: number }) => one.at <= t && t <= one.until + 0.5
  return (
    told.reaches.slice(told.reaches.indexOf(reach) + 1).some((one) => holds(one) && one.side() === side) ||
    told.points.some((one) => holds(one) && one.side() === side) ||
    told.poses.some(holds)
  )
}

/** Metres from the shoulder to the wrist of a straight arm. */
export const armLength = (rig: Rig, side: Side): number => rig.arms[side].upper + rig.arms[side].fore
