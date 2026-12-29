import { inverse, sub, turned } from '../figure/math.js'
import type { Figure, JointName, Vec3 } from '../figure/types.js'
import type { Stance } from './moments.js'
import type { Rig } from './rig.js'

/**
 * Head and trunk as simple forms, for telling whether a hand is in them: the head an ellipsoid, the trunk a piece with
 * an oval cross-section for each joint of the spine. Each has the size of the vertices that hang on its joint.
 */
export interface Form {
  part: 'head' | 'trunk'
  joint: number
  /** Its middle and half its sizes, in the axes of the A-pose from its joint on. */
  middle: Vec3
  half: Vec3
}

const TRUNK: readonly JointName[] = ['spine_1', 'spine_2', 'spine_3']

/** Hair is left out, a hand may be in it. Clothes count for the trunk: the skin under them may not be there. */
export function formsOf({ skeleton, parts }: Figure): Form[] {
  const boxes = new Map<number, { low: number[]; high: number[] }>()
  const head = skeleton.joints.findIndex(({ name }) => name === 'head')
  const trunk = new Set(TRUNK.map((name) => skeleton.joints.findIndex((joint) => joint.name === name)))
  for (const { material, positions, joints, weights } of parts) {
    if (material.kind !== 'skin' && material.kind !== 'cloth' && material.kind !== 'leather') continue
    for (let v = 0; v < positions.length / 3; v++) {
      let most = v * 4
      for (let k = most + 1; k < v * 4 + 4; k++) if (weights[k]! > weights[most]!) most = k
      const { follows, drape } = skeleton.skinning[joints[most]!]!
      if (drape || !(trunk.has(follows) || (follows === head && material.kind === 'skin'))) continue
      const box = boxes.get(follows) ?? { low: [9, 9, 9], high: [-9, -9, -9] }
      boxes.set(follows, box)
      for (let axis = 0; axis < 3; axis++) {
        const at = positions[v * 3 + axis]! - skeleton.joints[follows]!.rest[axis]!
        box.low[axis] = Math.min(box.low[axis]!, at)
        box.high[axis] = Math.max(box.high[axis]!, at)
      }
    }
  }
  return [...boxes].map(([joint, { low, high }]) => ({
    ...{ part: joint === head ? ('head' as const) : ('trunk' as const), joint },
    middle: low.map((at, axis) => (at + high[axis]!) / 2) as unknown as Vec3,
    half: low.map((at, axis) => (high[axis]! - at) / 2) as unknown as Vec3,
  }))
}

/** Metres that a place is under the surface of a form, straight out from its middle; 0 outside. */
export function depthIn({ part, joint, middle, half }: Form, frame: Stance, at: Vec3): number {
  const [x, y, z] = sub(turned(inverse(frame.world(joint)), sub(at, frame.place(joint))), middle)
  if (Math.abs(y) >= half[1]) return 0
  const up = part === 'head' ? y : 0
  const share = Math.hypot(x / half[0], up / half[1], z / half[2])
  if (share >= 1) return 0
  // At the very middle there is no way out that is the nearest: the thinnest one then.
  return share < 0.05 ? Math.min(half[0], half[2]) : Math.hypot(x, up, z) * (1 / share - 1)
}

/** What of a hand is looked at: wrist, knuckles and fingertips, by their joints. */
export const handPoints = ({ joint }: Rig, side: 'left' | 'right'): number[] =>
  ([`${side}_hand`, `${side}_hand_middle_1`, `${side}_hand_middle_4`] as const).map((name) => joint[name])
