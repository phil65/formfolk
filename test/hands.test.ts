import { expect, test } from 'bun:test'
import { createActor, type Fingers, HAND_SHAPE_NAMES, type HandShape, shapeHand } from '../src/act'
import { buildFigure, type Figure, jointsOf, standPose } from '../src/figure'
import { JOINTS } from '../src/model'
import { model } from './body'

type Joint = (typeof JOINTS)[number]
const anna = buildFigure({ name: 'Anna', body: { build: 'woman', height: 1.68 } }, model)
const tom = buildFigure({ name: 'Tom', body: { build: 'man', height: 1.92, waist: 1.05 } }, model)
const puppet = buildFigure({ name: 'Pip', look: 'puppet' })
const far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)

/** Where the joints of somebody are who stands with both hands in a shape. */
function hands(figure: Figure, shape: HandShape | Fingers) {
  const pose = standPose(figure)
  for (const side of ['left', 'right'] as const) shapeHand(figure, pose, side, shape)
  const places = jointsOf(figure, pose)
  return (name: Joint): [number, number, number] => {
    const j = JOINTS.indexOf(name)
    return [places[j * 3]!, places[j * 3 + 1]!, places[j * 3 + 2]!]
  }
}

test('a fist has its thumb over the folded fingers, on a small hand and a large one', () => {
  for (const figure of [anna, tom]) {
    const open = hands(figure, 'open')
    const fist = hands(figure, 'fist')
    const long = far(open('left_hand_index_1'), open('left_hand_index_4'))
    for (const side of ['left', 'right'] as const) {
      // The tip of the thumb lies by the middle of the folded middle finger, not out beside the hand.
      const over = far(fist(`${side}_hand_thumb_4`), fist(`${side}_hand_middle_3`))
      expect(over).toBeLessThan(0.45 * long)
      expect(far(open(`${side}_hand_thumb_4`), open(`${side}_hand_middle_3`))).toBeGreaterThan(long)
      // And it is not inside them: a finger and a thumb are about a fifth of a finger thick.
      for (const finger of ['index', 'middle'] as const) {
        for (const n of [2, 3, 4] as const) {
          expect(far(fist(`${side}_hand_thumb_4`), fist(`${side}_hand_${finger}_${n}`))).toBeGreaterThan(0.12 * long)
        }
      }
    }
  }
})

test('the hands of a runner are fists with the thumb closed', () => {
  const still = createActor(anna, { idle: false }).poseAt(0)
  const runner = createActor(anna, { idle: false })
  runner.go({ at: 0, to: [0, 0, 12], gait: 'run' })
  const running = runner.poseAt(2)
  const thumb = JOINTS.indexOf('left_hand_thumb_3') * 4
  const turned = (turns: Float32Array) => (2 * Math.acos(Math.min(1, Math.abs(turns[thumb + 3]!))) * 180) / Math.PI
  expect(turned(still.turns)).toBeLessThan(1)
  expect(turned(running.turns)).toBeGreaterThan(25)
})

test('every shape of a hand is sound on a person and on a puppet, and both hands mirror each other', () => {
  for (const figure of [anna, puppet]) {
    // A grown body is not quite the same on both sides: a shape may add a millimetre to that.
    const open = hands(figure, 'open')
    const apart = (at: ReturnType<typeof hands>, name: Joint) => {
      const [rx, ry, rz] = at(name.replace('left', 'right') as Joint)
      return far(at(name), [-rx, ry, rz])
    }
    for (const shape of HAND_SHAPE_NAMES) {
      const at = hands(figure, shape)
      for (const name of JOINTS.filter((joint) => joint.startsWith('left_hand'))) {
        expect(at(name).every(Number.isFinite)).toBe(true)
        expect(apart(at, name)).toBeLessThan(apart(open, name) + 0.001)
      }
    }
  }
})

test('shapes say what they are: fingers apart, a thumb up, two fingers, one finger', () => {
  const open = hands(anna, 'open')
  const tips = (at: ReturnType<typeof hands>) => far(at('left_hand_index_4'), at('left_hand_pinky_4'))
  expect(tips(hands(anna, 'wide'))).toBeGreaterThan(1.4 * tips(open))
  const long = far(open('left_hand_index_1'), open('left_hand_index_4'))
  const straight = (at: ReturnType<typeof hands>, finger: string) =>
    far(at(`left_hand_${finger}_1` as Joint), at(`left_hand_${finger}_4` as Joint)) / long
  const up = hands(anna, 'thumb-up')
  expect(far(up('left_hand_thumb_4'), up('left_hand_index_1'))).toBeGreaterThan(
    far(open('left_hand_thumb_4'), open('left_hand_index_1')),
  )
  expect(straight(up, 'index')).toBeLessThan(0.75)
  const peace = hands(anna, 'peace')
  expect(straight(peace, 'index')).toBeGreaterThan(0.99)
  expect(straight(peace, 'middle')).toBeGreaterThan(0.99)
  expect(straight(peace, 'ring')).toBeLessThan(0.75)
  expect(far(peace('left_hand_index_4'), peace('left_hand_middle_4'))).toBeGreaterThan(
    1.5 * far(open('left_hand_index_4'), open('left_hand_middle_4')),
  )
  const point = hands(anna, 'point')
  expect(straight(point, 'index')).toBeGreaterThan(0.98)
  expect(straight(point, 'middle')).toBeLessThan(0.75)
})

test('a hand finger by finger: what is named closes, the rest is straight', () => {
  const open = hands(anna, 'open')
  const three = hands(anna, { ring: 1, pinky: { bend: [1, 1, 0] }, thumb: 1 })
  for (const finger of ['index', 'middle'] as const) {
    expect(far(three(`left_hand_${finger}_4`), open(`left_hand_${finger}_4`))).toBeLessThan(1e-6)
  }
  for (const finger of ['ring', 'pinky', 'thumb'] as const) {
    expect(far(three(`left_hand_${finger}_4`), open(`left_hand_${finger}_4`))).toBeGreaterThan(0.02)
  }
  // Numbers out of range do what the nearest one in range does.
  const over = hands(anna, { index: 3, middle: { bend: [1, 1, 1], spread: -9 } })
  const full = hands(anna, { index: 1, middle: { bend: [1, 1, 1], spread: -1 } })
  expect(far(over('left_hand_index_4'), full('left_hand_index_4'))).toBeLessThan(1e-6)
  expect(far(over('left_hand_middle_4'), full('left_hand_middle_4'))).toBeLessThan(1e-6)
})

test('a hand whose joints lie in one place stays as it is, with turns that are turns', () => {
  const stub: Figure = {
    ...anna,
    skeleton: {
      ...anna.skeleton,
      joints: anna.skeleton.joints.map((joint) =>
        joint.name.startsWith('left_hand_')
          ? { ...joint, rest: anna.skeleton.joints[JOINTS.indexOf('left_hand')]!.rest }
          : joint,
      ),
    },
  }
  for (const shape of HAND_SHAPE_NAMES) {
    const pose = standPose(stub)
    shapeHand(stub, pose, 'left', shape)
    for (let j = 0; j < JOINTS.length; j++) {
      expect(Math.hypot(...pose.turns.subarray(j * 4, j * 4 + 4))).toBeCloseTo(1, 6)
    }
  }
})
