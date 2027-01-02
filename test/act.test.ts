import { expect, test } from 'bun:test'
import {
  type Actor,
  createActor,
  FEELING_NAMES,
  GESTURE_NAMES,
  type Order,
  ORDER_NAMES,
  ordersGuide,
  tell,
  GAITS,
  type Gait,
} from '../src/act'
import { tellOne } from '../demo/one'
import { bendOf, paceOver, pathThrough } from '../src/act/way'
import { about, buildFigure, type Figure, jointsOf, type Pose, type Vec3 } from '../src/figure'
import { JOINTS, SHAPES } from '../src/model'
import { model } from './body'

const anna = buildFigure({ name: 'Anna', body: { build: 'woman', height: 1.68 } }, model)
const joint = (name: (typeof JOINTS)[number]) => JOINTS.indexOf(name)
const shape = (name: (typeof SHAPES)[number]) => SHAPES.indexOf(name)
const at = (figure: Figure, pose: Pose, name: (typeof JOINTS)[number]): [number, number, number] => {
  const places = jointsOf(figure, pose)
  const j = joint(name)
  return [places[j * 3]!, places[j * 3 + 1]!, places[j * 3 + 2]!]
}
const far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)
/** Degrees a joint is turned against its parent. */
const turned = (pose: Pose, name: (typeof JOINTS)[number]) =>
  (2 * Math.acos(Math.min(1, Math.abs(pose.turns[joint(name) * 4 + 3]!))) * 180) / Math.PI
const sound = (pose: Pose) => [...pose.root, ...pose.turns, ...pose.shapes].every(Number.isFinite)

/** Somebody with a full day: every kind of order once. */
function busy(): Actor {
  const actor = createActor(anna)
  const there = actor.go({ at: 0.5, to: [1, 0, 3], via: [[0, 0, 1.5]], facing: 90 })
  actor.look([3, 1.2, 3], { at: 1, until: there + 1 })
  actor.feel('happy', 0.8, { at: 2, until: 6 }).feel('surprised', 0.5, { at: 3, until: 4 })
  const waved = actor.gesture('wave', { at: there })
  actor.say('Good morning, how are you today?', { at: waved })
  const seated = actor.sit({ at: waved + 2, until: waved + 5 })
  actor.point([4, 1, 3], { at: seated + 0.5, until: seated + 2 })
  actor.pose('arms-up', { at: actor.busyUntil + 1, until: actor.busyUntil + 3 })
  actor.go({ at: actor.busyUntil + 1, to: [0, 0, 0], gait: 'run' })
  return actor
}

test('the same orders give the same pose at the same second, asked in any order', () => {
  const [one, two] = [busy(), busy()]
  const seconds = Array.from({ length: 80 }, (_, i) => i * 0.31)
  const forth = seconds.map((t) => one.poseAt(t))
  const back = seconds
    .toReversed()
    .map((t) => two.poseAt(t))
    .toReversed()
  forth.forEach((pose, i) => {
    expect(sound(pose)).toBe(true)
    expect([...pose.root]).toEqual([...back[i]!.root])
    expect(pose.turns).toEqual(back[i]!.turns)
    expect(pose.shapes).toEqual(back[i]!.shapes)
    expect(Math.max(...pose.shapes)).toBeLessThanOrEqual(1)
  })
})

test('a walk arrives where it was sent, and says when', () => {
  for (const gait of Object.keys(GAITS) as Gait[]) {
    const actor = createActor(anna)
    const there = actor.go({ at: 1, to: [2, 0, 3], gait })
    expect(there).toBeGreaterThan(1)
    const { at: place, facing } = actor.placeAt(there)
    expect(far(place, [2, 0, 3])).toBeLessThan(1e-6)
    expect(facing).toBeCloseTo((Math.atan2(2, 3) * 180) / Math.PI, 3)
    // The hips are over that place, and stay.
    const hips = actor.poseAt(there + 0.5).root
    expect(Math.hypot(hips[0] - 2, hips[2] - 3)).toBeLessThan(0.08)
    expect(far(actor.poseAt(there + 5).root, hips)).toBeLessThan(0.08)
  }
  const stroll = createActor(anna).go({ at: 0, to: [0, 0, 6], gait: 'stroll' })
  const run = createActor(anna).go({ at: 0, to: [0, 0, 6], gait: 'run' })
  expect(run).toBeLessThan(stroll / 2)
})

test('a foot on the floor stays where it is, to a few millimetres', () => {
  for (const gait of Object.keys(GAITS) as Gait[]) {
    const actor = createActor(anna, { idle: false })
    const there = actor.go({ at: 0, to: [1.5, 0, 4], via: [[0, 0, 2]], gait })
    for (const side of ['left', 'right'] as const) {
      const floor = anna.skeleton.joints[joint(`${side}_foot`)]!.rest[1]
      let stood: [number, number, number] | undefined
      let stands = 0
      let moved = 0
      for (let t = 0; t <= there + 0.5; t += 1 / 120) {
        const ankle = at(anna, actor.poseAt(t), `${side}_foot`)
        // Flat on the floor: the ankle at its standing height.
        if (Math.abs(ankle[1] - floor) > 0.0005) {
          stood = undefined
          continue
        }
        if (!stood) stands++
        stood ??= ankle
        moved = Math.max(moved, far(ankle, stood))
      }
      expect(stands).toBeGreaterThan(2)
      expect(moved).toBeLessThan(0.003)
    }
  }
})

test('while the heel comes up, the toes stay', () => {
  const actor = createActor(anna, { idle: false })
  actor.go({ at: 0, to: [0, 0, 5] })
  const floor = anna.skeleton.joints[joint('left_toe_base')]!.rest[1]
  let lifted = 0
  for (let t = 1; t < 3; t += 1 / 120) {
    const toes = at(anna, actor.poseAt(t), 'left_toe_base')
    const ankle = at(anna, actor.poseAt(t), 'left_foot')
    if (Math.abs(toes[1] - floor) < 0.0005) lifted = Math.max(lifted, ankle[1])
  }
  // The ankle is well above where it stands while the toes are still down.
  expect(lifted).toBeGreaterThan(anna.skeleton.joints[joint('left_foot')]!.rest[1] + 0.04)
})

test('a turn on the spot ends facing there, with the feet under the body', () => {
  const actor = createActor(anna, { idle: false })
  const done = actor.turn({ at: 0, to: 170 })
  expect(actor.placeAt(done).facing).toBeCloseTo(170, 6)
  const pose = actor.poseAt(done + 0.2)
  const [left, right] = [at(anna, pose, 'left_foot'), at(anna, pose, 'right_foot')]
  // Facing 170°, their left is towards -x.
  expect(left[0]).toBeLessThan(right[0])
  expect(far(left, right)).toBeLessThan(0.3)
  expect(actor.turn({ at: done, to: [5, 0, 0] })).toBeGreaterThan(done)
  expect(actor.placeAt(1e3).facing).toBeCloseTo(90, 6)
})

test('a look stays inside what eyes, head and chest can do', () => {
  const actor = createActor(anna)
  actor.look([1.5, 1.6, 3], { at: 1, until: 4 })
  actor.look([-3, 0.2, -2], { at: 4, until: 8 })
  actor.look({ facing: 60, up: 20 }, { at: 8 })
  for (let t = 0; t < 12; t += 0.05) {
    const pose = actor.poseAt(t)
    expect(turned(pose, 'left_eye')).toBeLessThan(37)
    expect(turned(pose, 'neck') + turned(pose, 'head')).toBeLessThan(95)
    expect(turned(pose, 'spine_1') * 3).toBeLessThan(55)
  }
  // Eyes first: a tenth of a second after the look began they have turned, the head hardly.
  const early = actor.poseAt(1.12)
  const late = actor.poseAt(3)
  expect(turned(early, 'left_eye')).toBeGreaterThan(5)
  expect(turned(early, 'head')).toBeLessThan(turned(late, 'head') * 0.5 + 3)
  // What is nearly in front is looked at with eyes and head; the chest stays.
  expect(turned(late, 'spine_2')).toBeLessThan(3)
  // What is behind turns the chest too.
  expect(turned(actor.poseAt(7), 'spine_2') * 3).toBeGreaterThan(20)
})

test('they blink: the lids close now and then, and are open most of the time', () => {
  const actor = createActor(anna)
  const closed = shape('eyes_closed_l')
  const amounts = Array.from({ length: 30 * 60 }, (_, i) => actor.poseAt(i / 60).shapes[closed]!)
  expect(Math.max(...amounts)).toBeGreaterThan(0.95)
  const shut = amounts.filter((amount) => amount > 0.5).length / amounts.length
  expect(shut).toBeGreaterThan(0.005)
  expect(shut).toBeLessThan(0.1)
  const still = createActor(anna, { idle: false })
  expect(still.poseAt(3).turns).toEqual(still.poseAt(17.3).turns)
  expect(Math.max(...still.poseAt(3).shapes)).toBe(0)
})

test('standing is never quite still, and different for another seed', () => {
  const [one, other] = [createActor(anna, { seed: 1 }), createActor(anna, { seed: 2 })]
  expect(one.poseAt(5).turns).not.toEqual(one.poseAt(9).turns)
  expect(one.poseAt(5).turns).not.toEqual(other.poseAt(5).turns)
  // Alive, but on the spot: the feet do not move at all.
  const first = at(anna, one.poseAt(0), 'left_foot')
  for (let t = 0; t < 40; t += 0.7) expect(far(at(anna, one.poseAt(t), 'left_foot'), first)).toBeLessThan(0.001)
})

test('sitting: the hips come down to the seat, the feet stay, and going needs standing up first', () => {
  const actor = createActor(anna, { idle: false })
  const feet = at(anna, actor.poseAt(0), 'left_foot')
  const seated = actor.sit({ at: 1, height: 0.45 })
  const pose = actor.poseAt(seated + 1)
  expect(at(anna, pose, 'left_leg')[1]).toBeCloseTo(0.45 + 0.085 * (anna.measures.inseam / 0.77), 1)
  expect(pose.root[2]).toBeLessThan(-0.25)
  expect(far(at(anna, pose, 'left_foot'), feet)).toBeLessThan(0.003)
  expect(actor.headAt(seated + 1)[1]).toBeLessThan(actor.headAt(0)[1] - 0.3)
  // The hands lie on the thighs.
  expect(at(anna, pose, 'left_hand')[1]).toBeLessThan(at(anna, pose, 'left_leg')[1] + 0.2)
  expect(() => actor.go({ at: 5, to: [0, 0, 2] })).toThrow(/stand\(\{ at: 5 \}\)/)
  const up = actor.stand({ at: 5 })
  expect(actor.poseAt(up + 0.5).root[1]).toBeGreaterThan(pose.root[1] + 0.3)
  expect(actor.go({ at: up, to: [0, 0, 2] })).toBeGreaterThan(up)
  // A seat somewhere else: they have to stand in front of it, and are told where that is.
  const lost = createActor(anna)
  expect(() => lost.sit({ at: 0, on: { at: [2, 0.45, 2], facing: 0 } })).toThrow(
    /go\(\{ at, to: \[2, 0, 2\.\d+\], facing: 0 \}\)/,
  )
})

test('gestures move what they say, with the hand asked for', () => {
  const rest = createActor(anna, { idle: false }).poseAt(1)
  const right = createActor(anna, { idle: false })
  const until = right.gesture('wave', { at: 0 })
  expect(until).toBeCloseTo(2.4, 6)
  expect(at(anna, right.poseAt(1.2), 'right_hand')[1]).toBeGreaterThan(at(anna, rest, 'right_shoulder')[1])
  expect(far(at(anna, right.poseAt(1.2), 'left_hand'), at(anna, rest, 'left_hand'))).toBeLessThan(0.01)
  expect(right.poseAt(until + 0.1).turns).toEqual(rest.turns)
  const left = createActor(anna, { idle: false })
  left.gesture('wave', { at: 0, hand: 'left', until: 6 })
  expect(at(anna, left.poseAt(4), 'left_hand')[1]).toBeGreaterThan(at(anna, rest, 'left_shoulder')[1])
  const nodding = createActor(anna, { idle: false })
  nodding.gesture('nod', { at: 0 })
  expect(turned(nodding.poseAt(0.26), 'head') + turned(nodding.poseAt(0.26), 'neck')).toBeGreaterThan(8)
  // Pointing: the arm is straight and points there, with the hand on that side.
  const pointing = createActor(anna, { idle: false })
  pointing.point([-2, 1.4, 2], { at: 0, until: 3 })
  const pose = pointing.poseAt(1.5)
  const [shoulder, hand] = [at(anna, pose, 'right_arm'), at(anna, pose, 'right_hand')]
  const reach = far(hand, shoulder)
  const aim = far([-2, 1.4, 2], shoulder)
  const along = [0, 1, 2].reduce(
    (sum, i) => sum + ((hand[i]! - shoulder[i]!) * ([-2, 1.4, 2][i]! - shoulder[i]!)) / reach / aim,
    0,
  )
  expect(along).toBeGreaterThan(0.999)
})

test('feelings show in the face and add up; speech moves the mouth for as long as the text is', () => {
  const actor = createActor(anna, { idle: false })
  actor.feel('happy', 1, { at: 0, until: 4 }).feel('surprised', 0.5, { at: 2, until: 4 })
  const smile = shape('lip_corner_puller_l')
  const brows = shape('outer_brow_raiser_l')
  expect(actor.poseAt(1).shapes[smile]).toBeCloseTo(1, 5)
  expect(actor.poseAt(1).shapes[brows]).toBe(0)
  expect(actor.poseAt(3).shapes[brows]).toBeCloseTo(0.5, 5)
  expect(actor.poseAt(0.2).shapes[smile]).toBeGreaterThan(0)
  expect(actor.poseAt(0.2).shapes[smile]).toBeLessThan(1)
  expect(actor.poseAt(6).shapes[smile]).toBe(0)
  const short = createActor(anna).say('Hello.', { at: 1 })
  const long = createActor(anna).say('Hello, I would like to tell you a rather long story.', { at: 1 })
  expect(short).toBeGreaterThan(1.2)
  expect(long).toBeGreaterThan(short + 1.5)
  const speaker = createActor(anna, { idle: false })
  const said = speaker.say('Oh, hello there my friend', { at: 0 })
  const jaw = shape('jaw_drop')
  const open = Array.from({ length: 60 }, (_, i) => speaker.poseAt((i / 60) * said).shapes[jaw]!)
  expect(Math.max(...open)).toBeGreaterThan(0.3)
  expect(speaker.poseAt(said + 0.2).shapes[jaw]).toBe(0)
  // The mouth opens and closes: more than three times up and down.
  expect(
    open.filter((amount, i) => i > 0 && i < 59 && amount > open[i - 1]! && amount >= open[i + 1]!).length,
  ).toBeGreaterThan(3)
})

test('manner and ground show: tired is slower and bowed, and feet follow a slope', () => {
  const tired = createActor(anna, { manner: 'tired', idle: false })
  const calm = createActor(anna, { manner: 'calm', idle: false })
  expect(tired.go({ at: 0, to: [0, 0, 5] })).toBeGreaterThan(calm.go({ at: 0, to: [0, 0, 5] }) * 1.15)
  expect(at(anna, tired.poseAt(2), 'head')[1]).toBeLessThan(at(anna, calm.poseAt(2), 'head')[1])
  const uphill = createActor(anna, { ground: (_x, z) => 0.1 * z, idle: false })
  const there = uphill.go({ at: 0, to: [0, 0, 4] })
  expect(uphill.placeAt(there).at[1]).toBeCloseTo(0.4, 6)
  expect(at(anna, uphill.poseAt(there + 1), 'left_foot')[1]).toBeGreaterThan(0.4)
})

test('every order as data answers in words when it ends, and a wrong one says what to write', () => {
  const orders: Order[] = [
    { go: { to: [0, 0, 2], gait: 'stroll' } },
    { turn: 90 },
    { look: [1, 1.6, 2] },
    { look: null },
    { sit: { height: 0.5, until: 12 } },
    { feel: 'happy' },
    { feel: { name: 'sad', value: 0.5, until: 20 } },
    { feel: 'calm' },
    { face: { shape: 'jaw_drop', amount: 0.5, until: 21 } },
    { gesture: 'wave' },
    { gesture: { name: 'clap', hand: 'left', until: 30 } },
    { point: [1, 1, 1] },
    { reach: { to: [0.3, 1, 0.4], until: 33 } },
    { pose: 'squat' },
    { pose: 'none' },
    { say: 'Good morning!' },
    { stand: {} },
    { take: 'cup' },
    { put: { thing: 'cup', to: [0.35, 0.85, 2.15] } },
  ]
  const actor = createActor(anna)
  let now = 0
  const told = new Set<string>()
  for (const order of orders) {
    const answer = tell(actor, order, now)
    told.add(Object.keys(order)[0]!)
    expect(answer.text).toMatch(/^(Anna|The shape) .* \d+(\.\d)? s/)
    expect(answer.text).not.toContain('undefined')
    expect(Number.isFinite(answer.ends)).toBe(true)
    expect(answer.ends).toBeGreaterThanOrEqual(now)
    now = Math.max(now, answer.ends, actor.busyUntil) + 0.5
  }
  expect([...told].sort()).toEqual([...ORDER_NAMES].sort())
  for (let t = 0; t < now + 2; t += 0.37) expect(sound(actor.poseAt(t))).toBe(true)

  const wrong = (order: unknown) => {
    try {
      tell(createActor(anna), order as Order)
    } catch (error) {
      return (error as Error).message
    }
    return 'nothing was wrong'
  }
  expect(wrong({ walk: { to: [0, 0, 1] } })).toContain('The names are: go, turn, look')
  expect(wrong({ go: { to: 'the door' } })).toContain('like [0, 0, 2]')
  expect(wrong({ go: { to: [0, 0, 1], gait: 'gallop' } })).toContain('There are: stroll, walk, hurry, jog, run, sprint')
  expect(wrong({ feel: 'grumpy' })).toContain(`There are: ${FEELING_NAMES.join(', ')}`)
  expect(wrong({ gesture: 'bow' })).toContain(`There are: ${GESTURE_NAMES.join(', ')}`)
  expect(wrong({ pose: 'handstand' })).toContain('There are: a, stand')
  expect(wrong({ say: {} })).toContain('{ say: "Good morning!" }')
  for (const name of ORDER_NAMES) expect(ordersGuide()).toContain(`{ ${name}:`)
})

test('what a review found: a cancelled feeling never shows, a run does not jump, a seat on a hill holds', () => {
  // A feeling that is calmed at the second it starts stays away.
  const calmed = createActor(anna, { idle: false })
  calmed.feel('happy', 1, { at: 2 }).calm({ at: 2 })
  const smile = shape('lip_corner_puller_l')
  for (const t of [2.1, 2.2, 2.4]) expect(calmed.poseAt(t).shapes[smile]).toBeCloseTo(0, 6)

  // The hips of a runner go up and down without a jump from one frame to the next.
  const runner = createActor(anna, { idle: false })
  const there = runner.go({ at: 0, to: [0, 0, 12], gait: 'run' })
  let before = runner.poseAt(1).root[1]
  let most = 0
  for (let t = 1.005; t < there - 1; t += 0.005) {
    const now = runner.poseAt(t).root[1]
    most = Math.max(most, Math.abs(now - before))
    before = now
  }
  expect(most).toBeLessThan(0.012)

  // On ground at 2 m the hips sit on a seat 45 cm over it, and the head is where the pose has it.
  const hill = createActor(anna, { idle: false, ground: () => 2 })
  const seated = hill.sit({ at: 1, height: 0.45 })
  const pose = hill.poseAt(seated + 1)
  expect(pose.root[1]).toBeGreaterThan(2.3)
  expect(pose.root[1]).toBeLessThan(2.75)
  expect(Math.abs(hill.headAt(seated + 1)[1] - at(anna, pose, 'head')[1])).toBeLessThan(0.25)

  // Which hand points is asked when the pose is: a turn told later counts.
  const first = createActor(anna, { idle: false })
  first.turn({ at: 1, to: 180 })
  first.point([2, 1.4, 0], { at: 5, until: 8 })
  const second = createActor(anna, { idle: false })
  second.point([2, 1.4, 0], { at: 5, until: 8 })
  second.turn({ at: 1, to: 180 })
  expect([...second.poseAt(6).turns]).toEqual([...first.poseAt(6).turns])
})

test('math and order edge cases: non-finite inputs, zero axis/path, say speed, go gap, sit ends, empty pose', () => {
  // Zero-length axis returns unit identity quaternion.
  expect(about([0, 0, 0], 90)).toEqual([0, 0, 0, 1])
  // Zero-length path/pace never produce NaN.
  expect(paceOver(0, 1, 1, 1, 1)).toEqual({ total: 0, speed: 0, up: 0, down: 0, seconds: 0 })
  expect(bendOf(pathThrough([[0, 0]], 0))).toBe(0)

  // say speed and go gap reject invalid numbers.
  expect(() => createActor(anna).say('Hello', { at: 0, speed: 0 })).toThrow(/above 0/)
  expect(() => createActor(anna).say('Hello', { at: 0, speed: -1 })).toThrow(/above 0/)
  expect(() => createActor(anna).say('Hello', { at: 0, speed: Number.NaN })).toThrow(/above 0/)
  expect(() => createActor(anna).go({ at: 0, to: [0, 0, 1], gap: -1 })).toThrow(/from 0 up/)
  expect(() => createActor(anna).go({ at: 0, to: [0, 0, 1], gap: Number.NaN })).toThrow(/from 0 up/)

  // tell() rejects NaN/Infinity in places and numeric fields, and rejects empty { pose: {} }.
  const badOrders: unknown[] = [
    { look: [Number.NaN, 1, 2] },
    { go: { to: [Number.NaN, 0, 1] } },
    { go: { to: [0, 0, 1], at: Infinity } },
    { turn: Number.NaN },
    { sit: { height: Number.NaN } },
    { feel: { name: 'happy', value: Number.NaN } },
    { face: { shape: 'jaw_drop', amount: Infinity } },
    { pose: {} },
  ]
  for (const order of badOrders) {
    expect(() => tell(createActor(anna), order as Order)).toThrow()
  }

  // tell() sit with until returns the stand-up completion time, not an unrelated later busyUntil.
  const seated = createActor(anna, { idle: false })
  seated.say('A long speech much later in the timeline', { at: 20 })
  const sitAns = tell(seated, { sit: { at: 0, until: 3 } })
  expect(sitAns.ends).toBeGreaterThan(4)
  expect(sitAns.ends).toBeLessThan(6)

  // unturned() on a huge time offset completes promptly via binary search.
  const back = createActor(anna, { idle: false })
  const ans = tell(back, { go: { to: [0, 0, -0.4], at: 1e6 } })
  expect(ans.text).toContain('steps back')
})

test('a place with a hole or a broken number is refused, as data and as a call, and nothing of the order is kept', () => {
  const holed = <T>(list: T[]): T[] => (delete list[0], list)
  const hole = holed([0, 1, 2]) as unknown as Vec3
  for (const order of [
    { look: hole },
    { go: { to: hole } },
    {
      go: {
        to: [0, 0, 1],
        via: holed([
          [0, 0, 0],
          [1, 0, 0],
        ]),
      },
    },
    { take: { thing: 'cup', by: hole } },
  ]) {
    expect(() => tell(createActor(anna), order as unknown as Order)).toThrow(/three numbers|list of places|a place \[x/)
  }
  const actor = createActor(anna)
  const now = { at: 0 }
  const calls: (() => unknown)[] = [
    () => actor.look([Number.NaN, 1, 2], now),
    () => actor.look({ facing: Number.NaN }, now),
    () => actor.look([0, 1, 2], { at: Number.NaN }),
    () => actor.go({ at: 0, to: hole }),
    () => actor.go({ at: 0, to: [0, 0, 1], facing: Number.NaN }),
    () => actor.turn({ at: 0, to: Number.NaN }),
    () => actor.sit({ at: 0, height: Number.NaN }),
    () => actor.sit({ at: 0, on: { at: hole, facing: 0 } }),
    () => actor.feel('happy', Number.NaN, now),
    () => actor.face('jaw_drop', 1, { at: 0, rise: Number.NaN }),
    () => actor.point(hole, now),
    () => actor.reach([0, Infinity, 1], now),
    () => actor.pose('squat', { at: 0, blend: Number.NaN }),
    () => actor.gesture({ seconds: 1, keys: [{ at: 0.5, head: hole }] }, now),
    () => actor.say('Hello', { at: Number.NaN }),
  ]
  for (const call of calls) expect(call).toThrow(/number|place/)
  const untold = createActor(anna)
  for (const t of [0, 0.5, 2]) expect(actor.poseAt(t)).toEqual(untold.poseAt(t))
  // An end of Infinity is none, and what follows something asks later where it is.
  actor.look(() => [0, 1, 2], { at: 0, until: Infinity })
  expect(sound(actor.poseAt(1))).toBe(true)
})

test('which way somebody steps is told from this way alone, not from one before over the same ground', () => {
  for (const figure of [anna, buildFigure({ look: 'puppet' })]) {
    const actor = createActor(figure)
    tell(actor, { go: { to: [0, 0, 4], seconds: 12 } })
    const back = tell(actor, { go: { to: [0, 0, 2] } })
    expect(back.text).toContain('at a walk')
    expect(Math.abs(actor.placeAt(back.ends).facing)).toBeCloseTo(180, 3)
    // Speech that goes on long after is not when they set off.
    actor.say('So much to tell you about everything that happened today.', { at: back.ends })
    expect(tell(actor, { go: { to: [0, 0, 2.4], at: back.ends } }).text).toContain('steps back, still facing')
  }
})

test('a turn about an axis is as far however short the axis is, and none about no axis', () => {
  const up = about([1, 0, 0], 90)
  for (const long of [1e-200, 1e-13, 3, 1e200]) {
    about([long, 0, 0], 90).forEach((n, i) => expect(n).toBeCloseTo(up[i]!, 12))
  }
  expect(about([0, 0, 0], 90)).toEqual([0, 0, 0, 1])
})

test('the type of an order has all that tell hears', () => {
  const orders: Order[] = [{ face: { shape: 'jaw_drop', rise: 1, fall: 2 } }, { pose: null }]
  const actor = createActor(anna, { idle: false })
  for (const order of orders) tell(actor, order)
  const open = (t: number) => actor.poseAt(t).shapes[shape('jaw_drop')]!
  expect(open(0.5)).toBeCloseTo(open(1) / 2, 5)
})

test('on the test page a refused order ends nothing, and a new pose or feeling ends the one before', () => {
  const pose = (actor: Actor) => actor.poseAt(2)
  const before = createActor(anna)
  tellOne(before, { pose: 'squat' }, 0)
  tellOne(before, { feel: 'happy' }, 0)
  const squats = pose(before)
  for (const wrong of [
    { pose: { name: 'stride', blend: 'slow' } },
    { pose: 'strides' },
    { feel: { name: 'sad', rise: 'slow' } },
  ]) {
    expect(() => tellOne(before, wrong as unknown as Order, 1)).toThrow()
  }
  expect(pose(before)).toEqual(squats)
  tellOne(before, { pose: 'stride' }, 1)
  tellOne(before, { feel: 'sad' }, 1)
  const strides = createActor(anna)
  strides.pose('stride', { at: 1 }).feel('sad', 1, { at: 1 })
  const [one, other] = [before.poseAt(6), strides.poseAt(6)]
  one.turns.forEach((n, i) => expect(n).toBeCloseTo(other.turns[i]!, 5))
  one.shapes.forEach((n, i) => expect(n).toBeCloseTo(other.shapes[i]!, 5))
})
