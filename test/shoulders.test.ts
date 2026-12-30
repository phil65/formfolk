// Shoulders that go along with their arms: up and back as an arm is raised, and every hand still where it was told to be.
import { expect, test } from 'bun:test'
import { type Actor, createActor, type GestureKey, rigOf } from '../src/act'
import { shoulderBy } from '../src/act/shoulders'
import { buildFigure, type Figure, jointsOf, type Pose, type Vec3 } from '../src/figure'
import { add, dot, length, scaled, sub, unit } from '../src/figure/math'
import { JOINTS } from '../src/model'
import { model } from './body'

const anna = buildFigure({ name: 'Anna', body: { build: 'woman', height: 1.68 } }, model)
const tom = buildFigure({ name: 'Tom', body: { build: 'man', height: 1.95, waist: 1.1 } }, model)
const pip = buildFigure({ name: 'Pip', look: 'puppet' })
type Joint = (typeof JOINTS)[number]
const SIDES = ['left', 'right'] as const

const placesOf = (figure: Figure, pose: Pose) => {
  const places = jointsOf(figure, pose)
  return (name: Joint): Vec3 => {
    const j = JOINTS.indexOf(name) * 3
    return [places[j]!, places[j + 1]!, places[j + 2]!]
  }
}
/** Both arms straight along a way: x is out to their own side. */
const armsAlong = ([x, y, z]: Vec3): Omit<GestureKey, 'at'> => ({
  aims: { left_arm: [x, y, z], left_elbow: [x, y, z], right_arm: [-x, y, z], right_elbow: [-x, y, z] },
})
/** Somebody in the middle of a gesture that holds one key. */
function holding(figure: Figure, key: Omit<GestureKey, 'at'>) {
  const actor = createActor(figure, { idle: false, manner: 'calm' })
  actor.gesture({ seconds: 2, keys: [0.3, 0.7].map((at) => ({ at, ...key })) }, { at: 0 })
  return placesOf(figure, actor.poseAt(1))
}
/** Where the arm starts from the inner end of the collar bone, as shares of that way: out, up and forward. */
function starts(at: (name: Joint) => Vec3, side: 'left' | 'right'): Vec3 {
  const [x, y, z] = unit(sub(at(`${side}_arm`), at(`${side}_shoulder`)))
  return [side === 'left' ? x : -x, y, z]
}

test('a raised arm has its shoulder higher and farther back than a hanging one, the same on both sides', () => {
  for (const figure of [anna, tom, pip]) {
    const [down, aside, ahead, up] = (
      [
        [0.1, -1, 0],
        [1, 0, 0],
        [0, 0, 1],
        [0.1, 1, 0],
      ] as Vec3[]
    ).map((way) => holding(figure, armsAlong(way))) as [
      ReturnType<typeof holding>,
      ReturnType<typeof holding>,
      ReturnType<typeof holding>,
      ReturnType<typeof holding>,
    ]
    for (const side of SIDES) {
      const height = (at: typeof down) => starts(at, side)[1]
      expect(height(aside)).toBeGreaterThan(height(down) + 0.2)
      expect(height(up)).toBeGreaterThan(height(down) + 0.2)
      expect(height(ahead)).toBeGreaterThan(height(down) + 0.12)
      // To the side it goes back, forward it does not.
      expect(starts(aside, side)[2]).toBeLessThan(starts(down, side)[2] - 0.15)
      expect(starts(aside, side)[2]).toBeLessThan(starts(ahead, side)[2] - 0.15)
    }
    for (const at of [down, aside, ahead, up]) {
      const [left, right] = SIDES.map((side) => starts(at, side)) as [Vec3, Vec3]
      expect(length(sub(left, right))).toBeLessThan(1e-4)
    }
  }
})

test('the collar bone and the blade as they were measured: none of it jumps, wherever an arm passes', () => {
  // The hanging arm of the paper, and one that is straight up, from whatever side it gets there.
  const near = (way: Vec3, other: Vec3) => {
    const [a, b] = [shoulderBy(way), shoulderBy(other)]
    expect(Math.hypot(a.up - b.up, a.back - b.back)).toBeLessThan(0.05)
  }
  for (const y of [-1, 1])
    for (const way of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ] as const) {
      near([1e-3 * way[0], y, 1e-3 * way[1]], [0, y, 0])
    }
  // Round and round through straight down, straight up and behind the back: less than a degree for a degree of the arm.
  for (const [from, to] of [
    [
      [0, -1, 0],
      [1, 0, 0],
    ],
    [
      [0, -1, 0],
      [0, 0, 1],
    ],
    [
      [1, 0, 0],
      [0, 0, 1],
    ],
    [unit([0.05, -1, 0.02]), unit([0.4, 0, -1])],
    [unit([0.3, 1, -0.5]), unit([-1, 0.1, -0.4])],
  ] as [Vec3, Vec3][]) {
    const across = unit(sub(to, scaled(from, dot(from, to))))
    let before = shoulderBy(from)
    for (let degrees = 0.5; degrees <= 360; degrees += 0.5) {
      const a = (degrees * Math.PI) / 180
      const now = shoulderBy(add(scaled(from, Math.cos(a)), scaled(across, Math.sin(a))))
      expect(Math.hypot(now.up - before.up, now.back - before.back)).toBeLessThan(0.5)
      before = now
    }
  }
})

test('a hand gets to its place all the same, all around the shoulder', () => {
  for (const figure of [anna, pip]) {
    const { upper, fore } = rigOf(figure).arms.left
    const stands = placesOf(figure, createActor(figure, { idle: false }).poseAt(0))
    for (const side of SIDES) {
      const out = side === 'left' ? 1 : -1
      for (const way of [
        ...([
          [0.2, 1, 0.2],
          [1, 0, 0.1],
          [0, 0, 1],
          [0.3, -1, 0.4],
          [-0.4, 0.2, 1],
          [0.6, 0.2, -0.5],
        ] as Vec3[]),
        // Straight away from where the elbow points: there a little decides on which side it is.
        ...([
          [-0.55, 0.65, 0.5],
          [-0.45, 0.75, 0.45],
        ] as Vec3[]),
      ]) {
        const [x, y, z] = scaled(unit(way), 0.6 * (upper + fore))
        const to = add(stands(`${side}_arm`), [out * x, y, z])
        const actor = createActor(figure, { idle: false })
        actor.reach(to, { at: 0, until: 5, hand: side })
        expect(length(sub(placesOf(figure, actor.poseAt(2))(`${side}_hand`), to)), `${side} ${way}`).toBeLessThan(1e-4)
      }
    }
  }
})

test('aims point where they say, those of a shoulder as well', () => {
  const along = (at: (name: Joint) => Vec3, from: Joint, to: Joint) => unit(sub(at(to), at(from)))
  for (const way of [
    [0.1, 1, 0],
    [1, 0.2, 0.3],
    [0.2, -0.3, 1],
    [0.5, -0.5, -0.6],
  ] as Vec3[]) {
    const at = holding(anna, armsAlong(way))
    expect(dot(along(at, 'left_arm', 'left_elbow'), unit(way))).toBeGreaterThan(0.99999)
    expect(dot(along(at, 'left_elbow', 'left_hand'), unit(way))).toBeGreaterThan(0.99999)
  }
  const at = holding(anna, { aims: { left_shoulder: [1, 0.4, 0.2], left_arm: [1, 0, 1] } })
  expect(dot(along(at, 'left_shoulder', 'left_arm'), unit([1, 0.4, 0.2]))).toBeGreaterThan(0.99999)
  expect(dot(along(at, 'left_arm', 'left_elbow'), unit([1, 0, 1]))).toBeGreaterThan(0.99999)
})

test('an aimed shoulder stays where it points when the arm is turned on top', () => {
  const at = holding(anna, { aims: { left_shoulder: [1, 0.4, 0.2] }, turns: { left_arm: [-90, 0, 0] } })
  expect(dot(unit(sub(at('left_arm'), at('left_shoulder'))), unit([1, 0.4, 0.2]))).toBeGreaterThan(0.99999)
})

test('a hand gets to a place close to the shoulder', () => {
  const { upper, fore } = rigOf(anna).arms.left
  const start = placesOf(anna, createActor(anna, { idle: false }).poseAt(0))('left_arm')
  for (const way of [
    [0, 0, 1],
    [1, 0.5, 0.5],
    [-0.5, 0.5, 1],
  ] as Vec3[]) {
    const to = add(start, scaled(unit(way), 0.2 * (upper + fore)))
    const actor = createActor(anna, { idle: false })
    actor.reach(to, { at: 0, until: 5, hand: 'left' })
    expect(length(sub(placesOf(anna, actor.poseAt(2))('left_hand'), to)), `${way}`).toBeLessThan(1e-3)
  }
})

test('an elbow stays still while a hand is held somewhere, whatever the arm would do else', () => {
  const start = placesOf(anna, createActor(anna, { idle: false }).poseAt(0))('left_arm')
  const { upper, fore } = rigOf(anna).arms.left
  // Straight away from where the elbow points, a little to each side: there it would change its side most easily.
  for (const aside of [-0.02, -0.01, 0, 0.01, 0.02]) {
    const actor = createActor(anna, { idle: false })
    const away = scaled(unit([-0.5, 0.7, 0.5]), 0.5 * (upper + fore))
    actor.reach(add(add(start, away), [aside, 0, -aside]), { at: 0, hand: 'left' })
    actor.gesture('clap', { at: 1.5 })
    const elbow = (t: number) => placesOf(anna, actor.poseAt(t))('left_elbow')
    const first = elbow(1)
    for (let t = 1.5; t < 4; t += 0.1) expect(length(sub(elbow(t), first)), `${aside} at ${t} s`).toBeLessThan(1e-3)
  }
})

test('what manner and a shrug do to the shoulders comes on top', () => {
  const height = (actor: Actor, t: number) => starts(placesOf(actor.figure, actor.poseAt(t)), 'left')[1]
  const calm = createActor(anna, { idle: false, manner: 'calm' })
  const shrugs = createActor(anna, { idle: false, manner: 'calm' })
  shrugs.gesture('shrug', { at: 0 })
  // 15° of it.
  expect(height(shrugs, 0.9)).toBeGreaterThan(height(calm, 0.9) + 0.2)
  const forward = (manner: 'proud' | 'tired') =>
    starts(placesOf(anna, createActor(anna, { idle: false, manner }).poseAt(0)), 'left')[2]
  expect(forward('proud')).toBeLessThan(forward('tired') - 0.1)
})
