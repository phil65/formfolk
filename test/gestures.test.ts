import { expect, test } from 'bun:test'
import { createActor, type Ease, EASES, type Gesture, makeGesture, rigOf } from '../src/act'
import { gestureAt } from '../src/act/gestures'
import { buildFigure, type Pose } from '../src/figure'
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
  expect(() => makeGesture(rig, wrong)).toThrow(`There are: ${EASES.join(', ')}`)
})
