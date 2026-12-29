/** How far a skirt comes down on the legs of who sits: worked out from what was drawn. */
import type { Part, Vec3 } from '../figure/types.js'
import type { Bones } from './joints.js'
import { follow, highest, lowest } from './measures.js'
import { clamp, lerp } from './tools.js'

/** Cloth lies this share of the height off the leg. */
const OFF = 0.006
/** Of what stands off beside the legs so much stays: there it hangs in folds. */
const BESIDE = 0.3
/** Its outline is read in so many rows. */
const ROWS = 8

/** Places of the vertices that follow some skinning joints more than any other. */
const hung = (parts: readonly Part[], bones: ReadonlySet<number>): Vec3[] =>
  parts.flatMap(({ positions, joints }) => {
    const at: Vec3[] = []
    for (let v = 0; v < positions.length; v += 3) {
      if (bones.has(joints[(v / 3) * 4]!)) at.push([positions[v]!, positions[v + 1]!, positions[v + 2]!])
    }
    return at
  })

/**
 * Tells the joints of free cloth how near to a level leg it lies (`Drape.lies`): the cone of a skirt, as wide around a
 * leg that lies level as it was around one that stands, would be a hoop. What is behind the belly's front does not
 * count: there the lap is not to be seen. `seat`: from the joint of the hip down to what one sits on, and the cloth too.
 */
export function layDown({ free, skeleton, sizes }: Bones, parts: readonly Part[], seat: number): void {
  const thigh = follow(parts, skeleton, 'left_leg')
  if (!thigh.length) return
  const off = OFF * sizes.height
  for (const joints of Object.values(free)) {
    if (!joints.length) continue
    const { rest } = skeleton.skinning[joints[0]!.bone]!.drape!
    const [hipX, hipY, hipZ] = [Math.abs(rest[0]), rest[1], rest[2]]
    const cloth = hung(parts, new Set(joints.map(({ bone }) => bone)))
    if (!cloth.length) continue
    const deep = hipY - lowest(cloth, 1)
    /** Of how far cloth is from the joint, what is left when it lies `leg` and a little from it at its nearest. */
    const share = (leg: number, far: (at: Vec3) => number): number => {
      const rows = Array.from({ length: ROWS }, () => 0)
      for (const at of cloth) {
        const row = clamp(Math.floor(((hipY - at[1]) / deep) * ROWS), 0, ROWS - 1)
        rows[row] = Math.max(rows[row]!, far(at))
      }
      const belly = rows.find((one) => one > 0) ?? 0
      const seen = rows.filter((one, i) => one > 0 && (i === ROWS - 1 || ((i + 1) / ROWS) * deep > belly))
      return seen.length ? clamp(Math.max(...seen.map((one) => (leg + off) / one))) : 1
    }
    const front = share(highest(thigh, 2) - hipZ, (at) => at[2] - hipZ)
    const back = share(seat - off, (at) => hipZ - at[2])
    const beside = lerp(
      share(highest(thigh, 0) - hipX, (at) => Math.abs(at[0]) - hipX),
      1,
      BESIDE,
    )
    for (const { bone, z } of joints) {
      const joint = skeleton.skinning[bone]!
      const out = z > 0 ? front : z < 0 ? back : (front + back) / 2
      skeleton.skinning[bone] = { ...joint, drape: { ...joint.drape!, lies: [beside, out] } }
    }
  }
}
