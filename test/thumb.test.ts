// The thumb of a hand that holds something: over the fingers round a rod, round the near side of a cup.
import { expect, test } from 'bun:test'
import { createActor, rigOf, shapeHand } from '../src/act'
import { graspOf, type Grasp } from '../src/act/grasp'
import { handAxes } from '../src/act/hands'
import { thumbRound } from '../src/act/thumb'
import {
  buildFigure,
  type Figure,
  jointsOf,
  type Pose,
  posed,
  type Quat,
  restPose,
  turned,
  type Vec3,
} from '../src/figure'
import { add, cross, dot, length, sub } from '../src/figure/math'
import type { JOINTS } from '../src/model'
import { model } from './body'

type Joint = (typeof JOINTS)[number]
type Side = 'left' | 'right'
const anna = buildFigure({ name: 'Anna', body: { build: 'woman', height: 1.68 } }, model)
const tom = buildFigure({ name: 'Tom', body: { build: 'man', height: 1.92 } }, model)
const small = buildFigure({ name: 'Small', body: { build: 'woman', height: 1.5 } }, model)
const pip = buildFigure({ name: 'Pip', look: 'puppet' })
const SIDES = ['left', 'right'] as const
const FOUR = ['index', 'middle', 'ring', 'pinky'] as const

/** Where a joint of a pose is, from another place. */
const placeIn = (figure: Figure, pose: Pose, from: Vec3) => {
  const places = jointsOf(figure, pose)
  return (name: Joint): Vec3 => {
    const j = rigOf(figure).joint[name] * 3
    return sub([places[j]!, places[j + 1]!, places[j + 2]!], from)
  }
}

/** Metres from something round, and `high`, to the skin of the outer two bones of a thumb; below 0 it is in it. */
function toSkin(figure: Figure, pose: Pose, side: Side, middle: Vec3, line: Vec3, thick: number, high = 1): number {
  const { joints, skinning } = figure.skeleton
  const skin = figure.parts[0]!
  const at = posed(figure, skin, pose)
  let least = Infinity
  for (let v = 0; v < at.length / 3; v++) {
    const { name } = joints[skinning[skin.joints[v * 4]!]!.follows]!
    if (name !== `${side}_hand_thumb_2` && name !== `${side}_hand_thumb_3`) continue
    const from = sub([at[v * 3]!, at[v * 3 + 1]!, at[v * 3 + 2]!], middle)
    if (Math.abs(dot(line, from)) > high / 2) continue
    least = Math.min(least, length(cross(line, from)) - thick / 2)
  }
  return least
}

/** A hand as it holds something, the rest of the body as it was grown. */
function holding(figure: Figure, side: Side, { at, mount, closed }: Grasp) {
  const rig = rigOf(figure)
  const pose = restPose(figure)
  for (const [j, turn] of closed) pose.turns.set(turn, j * 4)
  const middle = add(rig.rest[rig.joint[`${side}_hand`]]!, at)
  return { pose, middle, line: turned(mount, [0, 1, 0]), place: placeIn(figure, pose, middle) }
}

test('round a cup the thumb lies against the side opposite the fingers, in either hand, level and at a slant', () => {
  for (const figure of [anna, tom, small]) {
    for (const side of SIDES) {
      const { along, palm } = handAxes(figure, side)
      for (const slant of [0, 25, -25]) {
        for (const thick of slant ? [0.07] : [0.05, 0.07, 0.09]) {
          const grasp = graspOf(rigOf(figure), side, thick, 'upright', slant)
          const { pose, middle, line, place } = holding(figure, side, grasp)
          const said = `${figure.name}, ${side}, ${thick} m, ${slant}°`
          const off = toSkin(figure, pose, side, middle, line, thick)
          expect(off, said).toBeGreaterThan(-0.004)
          expect(off, said).toBeLessThan(0.004)
          // Seen along the cup: the thumb this side of its middle, the fingers beyond it, both before the palm.
          const ahead = sub(along, [line[0] * dot(along, line), line[1] * dot(along, line), line[2] * dot(along, line)])
          expect(dot(place(`${side}_hand_thumb_3`), ahead), said).toBeLessThan(-0.005)
          for (const finger of FOUR) expect(dot(place(`${side}_hand_${finger}_3`), ahead), said).toBeGreaterThan(0)
          // It goes before the palm: farther than its root by most of its length.
          const [root, tip] = [place(`${side}_hand_thumb_1`), place(`${side}_hand_thumb_4`)]
          expect(dot(sub(tip, root), palm) / length(sub(tip, root)), said).toBeGreaterThan(0.45)
        }
      }
    }
  }
})

test('round something thin the thumb lies over the fingers, and one of a puppet does whatever it holds', () => {
  const over = (figure: Figure, side: Side, thick: number) => {
    const { joint } = rigOf(figure)
    const pose = restPose(figure)
    shapeHand(figure, pose, side, { thumb: 0.85 })
    const { closed } = graspOf(rigOf(figure), side, thick, 'upright')
    for (const n of [1, 2, 3] as const) {
      const j = joint[`${side}_hand_thumb_${n}`]
      const [, turn] = closed.find(([one]) => one === j)! as [number, Quat]
      turn.forEach((x, i) => expect(x).toBeCloseTo(pose.turns[j * 4 + i]!, 5))
    }
  }
  for (const side of SIDES) {
    for (const thick of [0.01, 0.02, 0.025]) for (const figure of [anna, tom, small]) over(figure, side, thick)
    for (const thick of [0.02, 0.05, 0.09]) over(pip, side, thick)
  }
})

test('from a rod to a cup the thumb goes over bit by bit: a millimetre more never moves its tip far', () => {
  for (const figure of [anna, small]) {
    let before: Vec3 | undefined
    for (let thick = 0.026; thick < 0.05; thick += 0.001) {
      const { place } = holding(figure, 'left', graspOf(rigOf(figure), 'left', thick, 'upright'))
      const wrist = place('left_hand')
      const tip = sub(place('left_hand_thumb_4'), wrist)
      if (before) expect(length(sub(tip, before)), `${figure.name}, ${thick} m`).toBeLessThan(0.008)
      before = tip
    }
  }
})

for (const [figure, side, high] of [
  [anna, 'left', 0.45],
  [tom, 'right', 0.9],
] as const) {
  test(`the thumb of ${figure.name} opens on the near side of a cup, closes round it and lets go without a jump`, () => {
    const thick = 0.07
    const who = createActor(figure, { idle: false })
    const from: Vec3 = [side === 'left' ? 0.2 : -0.2, high, 0.4]
    const by: Vec3 = [0, 0.05, 0]
    const has = who.take('cup', { at: 0, from, by, thick, hand: side })
    const down = who.put('cup', { at: has + 0.8, to: from })
    /** How far the thumb is off the cup. */
    const off = (t: number) => {
      const { at, turn } = who.thingAt('cup', t)!
      return toSkin(figure, who.poseAt(t), side, add(at, turned(turn, by)), turned(turn, [0, 1, 0]), thick, 0.1)
    }
    // Open until the hand is there, and again when it leaves.
    for (const t of [has - 0.35, has - 0.25, down + 0.25, down + 0.35]) expect(off(t)).toBeGreaterThan(0.01)
    // Round it from then on, also while the hand goes from its slant to level and back.
    for (let t = has; t < down; t += 0.15) {
      expect(off(t), `${figure.name} at ${t} s`).toBeGreaterThan(-0.005)
      expect(off(t), `${figure.name} at ${t} s`).toBeLessThan(0.008)
    }
    const tip = (t: number) => {
      const place = placeIn(figure, who.poseAt(t), [0, 0, 0])
      return sub(place(`${side}_hand_thumb_4`), place(`${side}_hand`))
    }
    let before = tip(0)
    for (let t = 1 / 60; t < down + 1; t += 1 / 60) {
      const now = tip(t)
      expect(length(sub(now, before)), `${figure.name} at ${t} s`).toBeLessThan(0.02)
      before = now
    }
  })
}

test('a thumb does not leap where its root passes the height of the middle of the thing', () => {
  const ends = (palm: number) =>
    thumbRound(
      {
        ...{ line: [0, 1, 0], ahead: [1, 0, 0], palm: [0, 0, 1] },
        ...{ half: 0.03, slant: 0, thumb: { long: [0.036, 0.01, 0.01], half: 0.005 } },
      },
      [-0.016, 0, palm],
    )
  const [below, above] = [ends(-1e-5), ends(1e-5)]
  for (const [n, bone] of below.entries()) expect(length(sub(bone, above[n]!))).toBeLessThan(0.01)
})
