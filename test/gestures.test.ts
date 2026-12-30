import { expect, test } from 'bun:test'
import {
  checkGesture,
  createActor,
  type Ease,
  EASES,
  type Gesture,
  GESTURES,
  type HandPlace,
  type Made,
  makeGesture,
  rigOf,
  tell,
} from '../src/act'
import { gestureAt } from '../src/act/gestures'
import { Body } from '../src/act/rig'
import { buildFigure, type Figure, jointsOf, type Pose, standPose } from '../src/figure'
import { JOINTS } from '../src/model'
import { model } from './body'

const anna = buildFigure({ name: 'Anna', body: { build: 'woman', height: 1.68 } }, model)
const rig = rigOf(anna)
/** Degrees a joint is turned against its parent. */
const turned = (pose: Pose, name: (typeof JOINTS)[number]) =>
  (2 * Math.acos(Math.min(1, Math.abs(pose.turns[JOINTS.indexOf(name) * 4 + 3]!))) * 180) / Math.PI

/** A bow of the head that takes the middle half of two seconds, travelled with an ease. */
const bow = (ease?: Ease): Gesture => ({
  seconds: 2,
  keys: [
    { at: 0.25, head: [0, 0, 0], ...(ease && { ease }) },
    { at: 0.75, head: [20, 0, 0] },
  ],
})
/** How far from the first key to the second a bow is at a second. */
const share = (ease: Ease | undefined, second: number) => gestureAt(makeGesture(rig, bow(ease)), second, 2).share

test('a key of a gesture says how the way to the next one is travelled', () => {
  expect(share(undefined, 1)).toBeCloseTo(0.5, 6)
  expect(share('smooth', 0.75)).toBeCloseTo(share(undefined, 0.75), 6)
  expect(share('linear', 0.75)).toBeCloseTo(0.25, 6)
  // Slow first and fast at the end, or the other way round.
  expect(share('in', 1)).toBeCloseTo(0.125, 6)
  expect(share('out', 1)).toBeCloseTo(0.875, 6)
  expect(share('hold', 1.49)).toBe(0)
  expect(share('hold', 1.5)).toBe(1)
  // Past the key and back to it; back from the key before it sets off.
  expect(share('past', 1.2)).toBeGreaterThan(1.05)
  expect(share('past', 1.5)).toBeCloseTo(1, 6)
  expect(share('wind', 0.9)).toBeLessThan(-0.05)
  expect(share('wind', 0.5)).toBeCloseTo(0, 6)
  for (const ease of EASES) {
    expect(share(ease, 0.5)).toBeCloseTo(0, 6)
    expect(share(ease, 1.5)).toBeCloseTo(1, 6)
  }
})

test('a body goes past a key and comes back to it when the ease says so', () => {
  const most = (ease: Ease) => {
    const actor = createActor(anna, { idle: false })
    actor.gesture(makeGesture(rig, bow(ease)), { at: 0 })
    let far = 0
    for (let t = 0.5; t <= 1.5; t += 0.02) {
      const pose = actor.poseAt(t)
      far = Math.max(far, turned(pose, 'head') + turned(pose, 'neck'))
    }
    return far
  }
  expect(most('past')).toBeGreaterThan(most('smooth') + 1.5)
  expect(most('past')).toBeLessThan(most('smooth') + 3)
})

test('an ease that is not there is an error that names the ones there are', () => {
  const wrong = { seconds: 1, keys: [{ at: 0.5, ease: 'bounce' as Ease }] }
  expect(() => makeGesture(rig, wrong)).toThrow(`there is no ease "bounce". There are: ${EASES.join(', ')}`)
})

const tom = buildFigure({ name: 'Tom', body: { build: 'man', height: 1.95, waist: 1.1 } }, model)
const pip = buildFigure({ name: 'Pip', look: 'puppet' })
type Joint = (typeof JOINTS)[number]
type Place = [number, number, number]
const sub = (a: readonly number[], b: readonly number[]): Place => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!]
const far = (a: readonly number[], b: readonly number[]) => Math.hypot(...sub(a, b))
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!
const unit = (a: Place): Place => a.map((n) => n / Math.hypot(...a)) as Place
const cross = (a: Place, b: Place): Place => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const placesOf = (figure: Figure, pose: Pose) => {
  const places = jointsOf(figure, pose)
  return (name: Joint): Place => {
    const j = JOINTS.indexOf(name)
    return [places[j * 3]!, places[j * 3 + 1]!, places[j * 3 + 2]!]
  }
}
/** Where the joints are in one key of a gesture, on somebody who stands and does nothing else. */
function keyed(figure: Figure, made: Made, key = 0) {
  const body = new Body(rigOf(figure))
  made.joints.forEach((j, i) => body.set(j, made.turns[key]![i]!))
  return placesOf(figure, { ...standPose(figure), turns: body.shown() })
}
const held = (reach: Gesture['keys'][number]['reach'], more: Partial<Gesture['keys'][number]> = {}): Gesture => ({
  seconds: 2,
  keys: [
    { at: 0.3, reach, ...more },
    { at: 0.7, reach, ...more },
  ],
})

test('a key puts the middle of a hand where it says, on a small person, a tall one and a puppet', () => {
  const place: HandPlace = { at: [-0.18, 0.12, 0.3], fingers: [0, 1, 0.2], palm: [0, 0, 1] }
  for (const figure of [anna, tom, pip]) {
    const at = keyed(figure, makeGesture(rigOf(figure), held({ right: place }, { hands: { right: 'open' } })))
    const size = figure.measures.eyeHeight / 1.6
    const chest = placesOf(figure, standPose(figure))('spine_3')
    const wanted = [chest[0] - 0.18 * size, chest[1] + 0.12 * size, chest[2] + 0.3 * size]
    expect(far(at('right_hand_middle_1'), wanted)).toBeLessThan(0.002)
    // The fingers point up and a little forward, the palm faces forward.
    const fingers = unit(sub(at('right_hand_middle_4'), at('right_hand_middle_1')))
    expect(dot(fingers, unit([0, 1, 0.2]))).toBeGreaterThan(0.97)
    const across = sub(at('right_hand_index_1'), at('right_hand_pinky_1'))
    expect(dot(unit(cross(across, fingers)), [0, 0, 1])).toBeGreaterThan(0.9)
    // The other arm hangs as before.
    const hangs = placesOf(figure, { ...standPose(figure), turns: new Body(rigOf(figure)).shown() })
    expect(far(at('left_hand'), hangs('left_hand'))).toBeLessThan(1e-6)
  }
})

test('a hand may be put by another joint: at the face in proportion to the head, or on the other hand', () => {
  for (const figure of [anna, pip]) {
    const stood = placesOf(figure, standPose(figure))
    const eyes = far(stood('left_eye'), stood('right_eye')) / 0.06
    const at = keyed(figure, makeGesture(rigOf(figure), held({ right: { at: [0, -0.1, 0.05], from: 'right_eye' } })))
    const eye = stood('right_eye')
    const wanted = [eye[0], eye[1] - 0.1 * eyes, eye[2] + 0.05 * eyes]
    // A puppet's arm is too short for its chin: then the hand is as near as the arm gets.
    const reach = far(stood('right_arm'), stood('right_elbow')) + far(stood('right_elbow'), stood('right_hand'))
    const away = far(wanted, stood('right_arm')) - reach - far(stood('right_hand'), stood('right_hand_middle_1'))
    expect(far(at('right_hand_middle_1'), wanted)).toBeLessThan(Math.max(0.002, away + 0.02))
  }
  const both = held({
    left: { at: [0.05, 0, 0.3], palm: [0, 1, 0] },
    right: { at: [0, 0.03, 0], from: 'left_hand_middle_1' },
  })
  const at = keyed(anna, makeGesture(rig, both))
  expect(far(at('right_hand_middle_1'), at('left_hand_middle_1'))).toBeCloseTo(
    0.03 * (anna.measures.eyeHeight / 1.6),
    3,
  )
})

test("a gesture of one's own plays through an order as through the actor, and mirrors to the other hand", () => {
  const stop = held({ right: { at: [-0.2, 0.17, 0.36], fingers: [0, 1, 0], palm: [0, 0, 1] } })
  const actor = createActor(anna, { idle: false })
  const answer = tell(actor, { gesture: { ...stop, at: 1 } })
  expect(answer).toEqual({ text: 'Anna does a gesture of 2 keys from 1 s until 3 s.', ends: 3 })
  const same = createActor(anna, { idle: false })
  expect(same.gesture(stop, { at: 1 })).toBe(3)
  expect(same.poseAt(2).turns).toEqual(actor.poseAt(2).turns)
  // In the middle the hand is before the right shoulder, afterwards the arm hangs again.
  const now = placesOf(anna, actor.poseAt(2))
  expect(now('right_hand')[2] - now('right_arm')[2]).toBeGreaterThan(0.2)
  expect(actor.poseAt(3.2).turns).toEqual(createActor(anna, { idle: false }).poseAt(3.2).turns)
  const left = createActor(anna, { idle: false })
  left.gesture(stop, { at: 1, hand: 'left' })
  const mirrored = placesOf(anna, left.poseAt(2))
  expect(mirrored('left_hand')[2] - mirrored('left_arm')[2]).toBeGreaterThan(0.2)
  expect(far(mirrored('right_hand'), placesOf(anna, left.poseAt(0))('right_hand'))).toBeLessThan(0.01)
})

test('the built-in gestures pass the check, and what is wrong with one says what to write', () => {
  for (const gesture of Object.values(GESTURES)) expect(checkGesture(gesture)).toEqual([])
  const wrong = (given: unknown) => checkGesture(given).join('\n')
  expect(wrong('wave')).toContain('A gesture is seconds and keys, like')
  expect(wrong({ keys: [] })).toContain('needs seconds')
  expect(wrong({ seconds: 2, keys: [] })).toContain('needs keys: at least one')
  expect(wrong({ seconds: 2, keys: [{ at: 0.5 }], loop: true })).toContain(
    'has no loop. Its fields: seconds, keys, repeat',
  )
  const key = (more: object) => wrong({ seconds: 2, keys: [{ at: 0.2 }, { at: 0.6, ...more }] })
  expect(wrong({ seconds: 2, keys: [{ at: 0.6 }, { at: 0.2 }] })).toContain('keys come in the order of their time')
  expect(wrong({ seconds: 2, keys: [{ at: 30 }] })).toContain('from 0 to 1')
  expect(key({ arms: {} })).toContain('keys[1] has no arms. Its fields: at, aims, turns, head, reach, hands, ease')
  expect(key({ aims: { right_wrist: [0, 1, 0] } })).toContain('there is no joint "right_wrist"')
  expect(key({ aims: { right_arm: [0, 0, 0] } })).toContain('the direction its bone points')
  expect(key({ head: 10 })).toContain('three numbers of degrees')
  expect(key({ ease: 'bounce' })).toContain(`There are: ${EASES.join(', ')}`)
  expect(key({ hands: { right: 'claw' } })).toContain(
    'There are: open, wide, relaxed, fist, grip, point, peace, thumb-up',
  )
  expect(key({ hands: { right: { index: 'bent' } } })).toContain('a number from 0 (straight) to 1 (closed)')
  expect(key({ hands: { both: 'fist' } })).toContain('the sides are left and right')
  expect(key({ hands: { right: { index: Number.NaN } } })).toContain('a number from 0 (straight) to 1 (closed)')
  expect(key({ hands: { right: { index: { bend: [0, 0, 0], spread: Number.NaN } } } })).toContain(
    '{ bend: [a, b, c], spread }',
  )
  expect(key({ reach: { right: [0, 1, 0] } })).toContain('is where the right hand is, like')
  expect(key({ reach: { right: { to: [0, 1, 0] } } })).toContain(
    'has no to. Its fields: at, from, fingers, palm, elbow',
  )
  expect(key({ reach: { right: { at: [0, 0, 0.3], from: 'right_elbow' } } })).toContain(
    'a joint of the arm that reaches',
  )
  expect(key({ reach: { right: { at: [0, 0, 0.3], palm: [0, 0, 0] } } })).toContain('not all 0')
  expect(key({ reach: { right: { at: [0, 0, 0.3] } }, aims: { right_arm: [0, 1, 0] } })).toContain(
    'leave one of them out',
  )
  // The actor and the order say the same, and nobody has moved.
  const actor = createActor(anna, { idle: false })
  const before = actor.poseAt(1).turns
  expect(() => tell(actor, { gesture: { seconds: 2, keys: [{ at: 2 }] } as never })).toThrow(
    'This gesture can not be made',
  )
  expect(() => tell(actor, { gesture: { hand: 'left' } as never })).toThrow('gesture needs a name (wave, nod')
  // A gesture with a field of a key beside its keys is still data, and is checked.
  const stray = { seconds: 2, turns: { right_arm: [0, 0, 0] }, keys: [{ at: 0.5 }] }
  expect(() => tell(actor, { gesture: stray as never })).toThrow(
    'A gesture has no turns. Its fields: seconds, keys, repeat',
  )
  expect(() => makeGesture(rig, { seconds: 1, keys: [{ at: 0.5, aims: { left_eye: [0, 0, 1] } }] })).toThrow(
    'nothing hangs on that joint',
  )
  expect(actor.poseAt(1).turns).toEqual(before)
  expect(actor.busyUntil).toBe(0)
})
