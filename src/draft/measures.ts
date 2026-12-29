/** What an actor and a reader want to know of a figure: from its bones and its trunk, and from what was drawn. */
import { measureRange } from '../figure/check.js'
import type { FigureMeasures, Part, Skeleton, Vec3 } from '../figure/types.js'
import { JOINTS } from '../model/names.js'
import type { Body } from './forms.js'
import { clamp } from './tools.js'
import type { Draft } from './types.js'

/** Those that are known before anything is drawn. */
export function plainMeasures({ bones, trunk }: Body) {
  const { hip, shoulder } = bones.sizes
  const waist = hip + 0.24 * (shoulder - hip)
  const chest = waist + 0.55 * (shoulder - waist)
  const at = (y: number) => trunk?.girth(y) ?? 0
  return {
    ...{ chest: at(chest), underbust: at((chest + waist) / 2), waist: at(waist), hip: at(hip), neck: at(shoulder) },
    eyeHeight: bones.at('left_eye')[1],
  }
}

/** Places of the vertices that follow a joint more than any other, free cloth left out. */
export function follow(parts: readonly Part[], { skinning }: Skeleton, name: string): Vec3[] {
  const wanted = skinning.map(({ follows, drape }) => !drape && JOINTS[follows] === name)
  return parts.flatMap(({ positions, joints }) =>
    Array.from(positions.subarray(0, positions.length / 3), (_, v) => v)
      .filter((v) => wanted[joints[v * 4]!])
      .map((v): Vec3 => [positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!]),
  )
}
export const lowest = (places: readonly Vec3[], a: number, start = Infinity) =>
  places.reduce((low, at) => Math.min(low, at[a]!), start)
export const highest = (places: readonly Vec3[], a: number, start = -Infinity) =>
  places.reduce((high, at) => Math.max(high, at[a]!), start)
const span = (places: readonly Vec3[], a: number) => (places.length ? highest(places, a) - lowest(places, a) : 0)

/** All of them. What is worked out from the forms is a guess and stays within what a figure may say of itself. */
export function measuresOf(draft: Draft, body: Body, parts: readonly Part[]): FigureMeasures {
  const { bones, trunk } = body
  const { hip, arm, shoulderWidth, height } = bones.sizes
  const thigh = follow(parts, bones.skeleton, 'left_leg')
  const upperArm = follow(parts, bones.skeleton, 'left_arm')
  const crotch = trunk?.bottom ?? lowest(follow(parts, bones.skeleton, 'hips'), 1, hip)
  // A thigh that lies level on a seat has its back down.
  const back = Math.max(0, bones.at('left_leg')[2] - lowest(thigh, 2))
  // Around a leg or an arm: as if it were as wide as it is deep.
  const around = (places: readonly Vec3[]) => Math.PI * span(places, 2)
  const within = (name: string, value: number, least = 0) => {
    const [low, high] = measureRange(name)
    return clamp(value, Math.max(low, least), high)
  }
  return {
    ...{ height, arm, soleHeight: 0, ...plainMeasures(body) },
    shoulders: within('shoulders', shoulderWidth + span(upperArm, 2)),
    upperArm: within('upperArm', around(upperArm)),
    thigh: within('thigh', around(thigh), 0.05),
    inseam: within('inseam', crotch, 0.05),
    seat: within('seat', Math.max(back, hip - crotch)),
    ...draft.measures,
  }
}
