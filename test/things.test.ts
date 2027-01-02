import { expect, test } from 'bun:test'
import { Object3D } from 'three'
import { type Actor, checkMotion, createActor, type Order, ordersGuide, tell } from '../src/act'
import { graspOf } from '../src/act/grasp'
import { buildFigure, type Figure, jointsOf, type Pose, turned, type Vec3 } from '../src/figure'
import { rigOf } from '../src/act'
import { handAxes } from '../src/act/hands'
import { type Hold, jointIn } from '../src/act/holding'
import { looksAt } from '../src/act/swing'
import { toldOf } from '../src/act/told'
import { JOINTS } from '../src/model'
import { placeThing } from '../src/three'
import { model } from './body'

const anna = buildFigure({ name: 'Anna', body: { build: 'woman', height: 1.68 } }, model)
const bruno = buildFigure({ name: 'Bruno', body: { build: 'man', height: 1.85 } }, model)
const pip = buildFigure({ name: 'Pip', look: 'puppet' })

const far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)
const joint = (figure: Figure, pose: Pose, name: (typeof JOINTS)[number]): Vec3 => {
  const j = JOINTS.indexOf(name) * 3
  const places = jointsOf(figure, pose)
  return [places[j]!, places[j + 1]!, places[j + 2]!]
}
/** How far the tip of the middle finger is from its knuckle, against a straight finger. */
const straight = (figure: Figure, pose: Pose, side: 'left' | 'right') => {
  const at = ([1, 2, 3, 4] as const).map((n) => joint(figure, pose, `${side}_hand_middle_${n}`))
  return far(at[0]!, at[3]!) / (far(at[0]!, at[1]!) + far(at[1]!, at[2]!) + far(at[2]!, at[3]!))
}
const tableHigh = (figure: Figure) => 0.5 * figure.measures.height

/** Takes a cup from a table, carries it to another one and puts it there. */
function carrying(figure: Figure): { who: Actor; from: Vec3; to: Vec3; has: number; down: number } {
  const who = createActor(figure)
  const from: Vec3 = [-0.15, tableHigh(figure), 0.3]
  const to: Vec3 = [-0.1, tableHigh(figure), 2.8]
  const has = who.take('cup', { at: 1, from, by: [0, 0.05, 0] })
  const there = who.go({ at: has + 0.5, to: [0, 0, 2.5] })
  return { who, from, to, has, down: who.put('cup', { at: there, to }) }
}

test('a thing stands where it was, is in the hand, and stands where it was put, of a person and of a puppet', () => {
  for (const figure of [anna, pip]) {
    const { who, from, to, has, down } = carrying(figure)
    expect(who.thingAt('cup', 0)).toEqual({ at: from, turn: [0, 0, 0, 1], since: -Infinity })
    expect(far(who.thingAt('cup', has - 0.01)!.at, from)).toBe(0)
    // Taken and put down it does not jump.
    expect(far(who.thingAt('cup', has)!.at, from)).toBeLessThan(0.01)
    expect(far(who.thingAt('cup', down - 1e-4)!.at, to)).toBeLessThan(0.01)
    const last = who.thingAt('cup', down + 5)!
    expect(last.at).toEqual(to)
    expect(last.since).toBe(down)
    expect(last.hand).toBeUndefined()
    let before = who.thingAt('cup', has)!.at
    for (let t = has; t < down; t += 0.02) {
      const { at, turn, hand } = who.thingAt('cup', t)!
      expect(hand).toBe('right')
      expect(far(at, before)).toBeLessThan(0.06)
      before = at
      // In the hand all the way, and upright.
      const wrist = joint(figure, who.poseAt(t), 'right_hand')
      expect(far([at[0], at[1] + 0.05, at[2]], wrist)).toBeLessThan(0.13)
      expect(turned(turn, [0, 1, 0])[1]).toBeGreaterThan(0.999)
    }
  }
})

test('the hand gets there without a jump, is at the thing when it takes it and closes round it until it is put down', () => {
  for (const figure of [anna, pip]) {
    const { who, from, has, down } = carrying(figure)
    const { at: inHand } = graspOf(rigOf(figure), 'right', 0.03, 'upright')
    const grip = Math.hypot(...inHand)
    const wrist = joint(figure, who.poseAt(has), 'right_hand')
    expect(Math.abs(far(wrist, [from[0], from[1] + 0.05, from[2]]) - grip)).toBeLessThan(0.01)
    const [open, shut] = [straight(figure, who.poseAt(0), 'right'), straight(figure, who.poseAt(has), 'right')]
    expect(shut).toBeLessThan(open - 0.15)
    // Closed all the way; a little more or less as the hand goes from its slant at the table to how it carries the cup.
    for (let t = has; t <= down; t += 0.1)
      expect(Math.abs(straight(figure, who.poseAt(t), 'right') - shut)).toBeLessThan(0.05)
    expect(straight(figure, who.poseAt(down + 2), 'right')).toBeGreaterThan(open - 0.01)
    // The other hand has nothing to do with it.
    expect(straight(figure, who.poseAt(has), 'left')).toBeGreaterThan(open - 0.01)
    let before = joint(figure, who.poseAt(0.9), 'right_hand')
    for (let t = 0.92; t < down + 1.2; t += 0.02) {
      const now = joint(figure, who.poseAt(t), 'right_hand')
      expect(far(now, before)).toBeLessThan(0.07)
      before = now
    }
  }
})

/** Degrees between two turns. */
const between = (a: readonly number[], b: readonly number[]) =>
  (2 * Math.acos(Math.min(1, Math.abs(a.reduce((sum, x, i) => sum + x * b[i]!, 0)))) * 180) / Math.PI
/** How a joint of a pose stands in the world. */
const standing = (figure: Figure, pose: Pose, name: (typeof JOINTS)[number]) => {
  const rig = rigOf(figure)
  return jointIn(rig, pose, rig.joint[name]).turn
}

test('a hand comes to a cup at a slant and goes level with it, while the cup stays upright and nothing jumps', () => {
  for (const [figure, side] of [
    [anna, 'left'],
    [bruno, 'right'],
  ] as const) {
    const out = side === 'left' ? 1 : -1
    const who = createActor(figure)
    const from: Vec3 = [0.2 * out, 0.45, 0.45]
    const to: Vec3 = [0.17 * out, 0.8, 0.4]
    const has = who.take('cup', { at: 0, from, by: [0, 0.05, 0], thick: 0.07, hand: side })
    const down = who.put('cup', { at: has + 1, to })
    const { along } = handAxes(figure, side)
    /** Degrees the hand points down. */
    const slant = (t: number) =>
      (-Math.asin(turned(standing(figure, who.poseAt(t), `${side}_hand`), along)[1]) * 180) / Math.PI
    expect(slant(has)).toBeGreaterThan(25)
    expect(slant(has + 0.9)).toBeLessThan(10)
    expect(slant(down)).toBeGreaterThan(10)
    // No finger is in the table while it takes the cup or lets go of it.
    for (const [t, high] of [
      [has - 0.2, from[1]],
      [has, from[1]],
      [down, to[1]],
      [down + 0.2, to[1]],
    ] as const) {
      for (const finger of ['index', 'middle', 'ring', 'pinky'] as const) {
        expect(joint(figure, who.poseAt(t), `${side}_hand_${finger}_4`)[1]).toBeGreaterThan(high)
      }
    }
    const at = (t: number) => ({
      cup: who.thingAt('cup', t)!,
      hand: standing(figure, who.poseAt(t), `${side}_hand`),
      wrist: joint(figure, who.poseAt(t), `${side}_hand`),
      tip: joint(figure, who.poseAt(t), `${side}_hand_index_4`),
    })
    let before = at(0)
    for (let t = 1 / 60; t < down + 1; t += 1 / 60) {
      const now = at(t)
      expect(turned(now.cup.turn, [0, 1, 0])[1]).toBeGreaterThan(0.99999)
      expect(far(now.cup.at, before.cup.at)).toBeLessThan(0.05)
      expect(between(now.cup.turn, before.cup.turn)).toBeLessThan(2)
      expect(between(now.hand, before.hand)).toBeLessThan(5)
      expect(far(now.wrist, before.wrist)).toBeLessThan(0.05)
      expect(far(now.tip, before.tip)).toBeLessThan(0.06)
      before = now
    }
  }
})

test('what is in a hand that still comes back from putting something else down stays upright', () => {
  const upright = (who: Actor, thing: string, from: number, until: number) => {
    let before = who.thingAt(thing, from)!.at
    for (let t = from; t < until; t += 1 / 30) {
      const { at, turn } = who.thingAt(thing, t)!
      expect(turned(turn, [0, 1, 0])[1], `${thing} at ${t} s`).toBeGreaterThan(0.9999)
      expect(far(at, before)).toBeLessThan(0.08)
      before = at
    }
  }
  for (const hand of ['left', 'right'] as const) {
    const out = hand === 'left' ? 1 : -1
    const low: Vec3 = [0.2 * out, 0.45, 0.45]
    const cup = { by: [0, 0.05, 0] as Vec3, thick: 0.07, hand }
    const who = createActor(anna)
    const has = who.take('cup', { at: 0, from: low, ...cup })
    // Put down again at once: the way there begins before the way back is over.
    const down = who.put('cup', { at: has, to: low })
    who.take('bottle', { at: down, hand })
    upright(who, 'cup', 0, down + 1)
    upright(who, 'bottle', down, down + 1.5)
    const other = createActor(anna)
    other.take('bag', { at: 0, carry: 'hanging', hand })
    const there = other.put('bag', { at: 0.5, to: [0.3 * out, 0.55, 0.3] })
    other.take('bottle', { at: there, hand })
    upright(other, 'bottle', there, there + 1.5)
  }
})

test('at a slant every finger closes round the thing as it lies across the hand, and the thumb as in a level hand', () => {
  const rig = rigOf(anna)
  const [level, steep] = [graspOf(rig, 'left', 0.03, 'upright'), graspOf(rig, 'left', 0.03, 'upright', 30)]
  expect(steep.at).toEqual(level.at)
  expect(between(steep.mount, level.mount)).toBeCloseTo(30, 3)
  const turnOf = ({ closed }: typeof level, name: (typeof JOINTS)[number]) =>
    closed.find(([j]) => j === rig.joint[name])![1]
  for (const n of [1, 2, 3] as const) {
    expect(turnOf(steep, `left_hand_thumb_${n}`)).toEqual(turnOf(level, `left_hand_thumb_${n}`))
  }
  expect(between(turnOf(steep, 'left_hand_pinky_1'), turnOf(level, 'left_hand_pinky_1'))).toBeGreaterThan(5)
  expect(steep.low).toBeGreaterThan(level.low + 0.01)
})

test('for the handle of a bag on a chair the elbow goes out and up, for one near the floor it stays', () => {
  const elbow = (y: number, z: number) => {
    const who = createActor(anna)
    const from: Vec3 = [0.25, y, z]
    const has = who.take('bag', { at: 0, from, by: [0, 0.34, 0], carry: 'hanging', thick: 0.02 })
    expect(far(who.thingAt('bag', has)!.at, from)).toBeLessThan(0.01)
    const hold = toldOf(who)!.holds[0]!
    expect(hold.from!.grasp).toBe(hold.grasp)
    return hold.from!.lift
  }
  expect(elbow(0.45, 0.35)).toBeGreaterThan(20)
  expect(elbow(0, 0.3)).toBe(0)
})

test('somebody bends as far as needed: to a bag on the floor, and from a chair to a table', () => {
  const who = createActor(anna)
  const bag: Vec3 = [0.25, 0.35, 0.3]
  const has = who.take('bag', { at: 0, from: bag, carry: 'hanging', thick: 0.02 })
  const eyes = (t: number) => joint(anna, who.poseAt(t), 'head')[1]
  expect(who.thingAt('bag', has)!.hand).toBe('left')
  expect(far(who.thingAt('bag', has)!.at, bag)).toBeLessThan(0.01)
  expect(eyes(has)).toBeLessThan(eyes(0) - 0.3)
  // It hangs beside the leg: upright, lower than the hips, and its z the way they face.
  const { at, turn } = who.thingAt('bag', 3)!
  expect(at[1]).toBeLessThan(joint(anna, who.poseAt(3), 'hips')[1])
  expect(turned(turn, [0, 1, 0])[1]).toBeGreaterThan(0.999)
  expect(turned(turn, [0, 0, 1])[2]).toBeGreaterThan(0.95)

  const sits = createActor(anna)
  const seated = sits.sit({ at: 0, height: 0.45 })
  const hips = joint(anna, sits.poseAt(seated), 'hips')
  const glass: Vec3 = [-0.2, 0.8, hips[2] + 0.55]
  const taken = sits.take('glass', { at: seated, from: glass })
  expect(far(sits.thingAt('glass', taken)!.at, glass)).toBeLessThan(0.01)
  expect(far(joint(anna, sits.poseAt(taken), 'hips'), hips)).toBeLessThan(0.02)
})

test('a bag from the start, a cup taken again from where it was put, a thing two people have after each other', () => {
  const who = createActor(anna)
  expect(who.take('bag', { at: 0, hand: 'left', carry: 'hanging' })).toBe(0)
  expect(who.thingAt('bag', 0)!.hand).toBe('left')
  const { at } = who.thingAt('bag', 0)!
  expect(at[0]).toBeGreaterThan(0.15)
  // With the hand on its side full, the other one goes.
  const has = who.take('cup', { at: 1, from: [0.15, 0.85, 0.3] })
  expect(who.thingAt('cup', has)!.hand).toBe('right')
  const down = who.put('cup', { at: 3, to: [-0.1, 0.85, 0.32] })
  const again = who.take('cup', { at: down + 1 })
  expect(far(who.thingAt('cup', again)!.at, [-0.1, 0.85, 0.32])).toBeLessThan(0.01)
  expect(who.things).toEqual(['bag', 'cup'])

  const late = createActor(anna)
  late.take('letter', { at: 5 })
  expect(late.thingAt('letter', 4.9)).toBeUndefined()

  const { who: first, to, down: put } = carrying(anna)
  const second = createActor(bruno, { at: [0, 0, 3.2], facing: 180 })
  const theirs = second.take('cup', { at: put + 1, from: to })
  const cup = new Object3D()
  for (const [t, one] of [
    [put - 0.5, first],
    [put + 0.5, first],
    [theirs + 1, second],
  ] as const) {
    placeThing(cup, 'cup', [second, first], t)
    expect(cup.position.toArray()).toEqual([...one.thingAt('cup', t)!.at])
    expect(cup.visible).toBe(true)
  }
  placeThing(cup, 'letter', late, 1)
  expect(cup.visible).toBe(false)
  expect(() => placeThing(cup, 'hat', [first, second], 1)).toThrow('Nobody was told to take "hat"')
})

test('people may look at, and point to, what they and others hold: nobody waits for anybody', () => {
  const { who: one, has } = carrying(anna)
  const two = createActor(bruno, { at: [0.6, 0, 1.5], facing: 200 })
  const taken = two.take('ball', { at: 1, from: [0.35, 0.95, 1.2] })
  const cup = (t: number) => one.thingAt('cup', t)!.at
  const ball = (t: number) => two.thingAt('ball', t)!.at
  one.look(cup, { at: 0, until: has + 1 }).look(ball, { at: has + 1 })
  two.look(ball, { at: 0, until: 2 }).look(cup, { at: 2 })
  two.point(cup, { at: taken + 1, hand: 'left' })
  one.reach(ball, { at: 3, until: 4, hand: 'left' })
  const seconds = [0.5, 1.5, has, 2.5, 3.5, 5]
  const asked = seconds.map((t) => ({ pose: one.poseAt(t), other: two.poseAt(t), cup: cup(t), ball: ball(t) }))
  // In another order, and the things before the poses, it is all the same.
  for (const i of [3, 0, 5, 2, 4, 1]) {
    expect(ball(seconds[i]!)).toEqual(asked[i]!.ball)
    expect(cup(seconds[i]!)).toEqual(asked[i]!.cup)
    expect(two.poseAt(seconds[i]!)).toEqual(asked[i]!.other)
    expect(one.poseAt(seconds[i]!)).toEqual(asked[i]!.pose)
  }
  // The thing that is asked for is in the hand of the pose that is asked for.
  const wrist = joint(anna, one.poseAt(2.5), 'right_hand')
  const { at } = one.thingAt('cup', 2.5)!
  expect(far([at[0], at[1] + 0.05, at[2]], wrist)).toBeLessThan(0.13)
})

test('the same orders give the same, whenever one asks', () => {
  const [a, b] = [carrying(anna).who, carrying(anna).who]
  const seconds = [6, 0.3, 1.7, 1.95, 4, 2.2]
  const first = seconds.map((t) => [a.thingAt('cup', t), a.poseAt(t)])
  const back = seconds.toReversed().map((t) => [b.thingAt('cup', t), b.poseAt(t)])
  expect(back.toReversed()).toEqual(first)
})

test('what can not be is said where it is told, with what to write instead, and leaves everything as it was', () => {
  const who = createActor(anna)
  const cup: Vec3 = [0, 0.85, 1.5]
  const error = (tried: () => unknown): string => {
    try {
      tried()
    } catch (e) {
      return (e as Error).message
    }
    throw new Error('It should have thrown')
  }
  const message = error(() => who.take('cup', { at: 1, from: cup }))
  expect(message).toMatch(
    /^"cup" at \[0, 0\.85, 1\.5\] is [\d.]+ m farther than the right arm of Anna reaches at 1\.9 s/,
  )
  expect(who.things).toEqual([])
  // The advice holds.
  const [, x, z, facing] = message.match(/write go\(\{ at, to: \[(.*), 0, (.*)\], facing: (.*) \}\)/)!
  const there = who.go({ at: 0, to: [Number(x), 0, Number(z)], facing: Number(facing) })
  const has = who.take('cup', { at: there, from: cup })
  expect(far(who.thingAt('cup', has)!.at, cup)).toBeLessThan(0.02)

  expect(error(() => who.take('cup', { at: 9 }))).toContain('has "cup" already, in the right hand')
  expect(error(() => who.take('pen', { at: 9, hand: 'right' }))).toContain(
    'The right hand of Anna is full at 9 s, with "cup"',
  )
  expect(error(() => who.take('pen', { at: 9, hand: 'right' }))).toContain('or hand: "left"')
  who.take('bag', { at: 9, hand: 'left' })
  expect(error(() => who.take('pen', { at: 12 }))).toContain('Both hands of Anna are full')
  expect(error(() => who.put('hat', { at: 9, to: cup }))).toContain('was never told to take it')
  expect(error(() => who.put('cup', { at: 0, to: cup }))).toContain('at 0 s, Anna takes it at')
  expect(error(() => who.put('cup', { at: 12, to: [3, 0.8, 3] }))).toContain('write go({ at, to:')
  expect(who.thingAt('cup', 20)!.hand).toBe('right')
  who.put('cup', { at: 12, to: cup })
  expect(error(() => who.put('cup', { at: 15, to: cup }))).toContain('Anna puts it down at 12.75 s')
  expect(error(() => who.thingAt('hut', 1))).toContain('the things there are: cup, bag')

  const fresh = createActor(anna)
  expect(error(() => fresh.take('lamp', { at: 0, from: [0, 2.6, 0.3] }))).toContain('at a height of 2.6 m')
  expect(error(() => fresh.take('lamp', { at: 0, from: [0, 2.6, 0.3] }))).toContain('lower')
  expect(error(() => fresh.take('cup', { at: 0, from: [0, 0.9, -0.4] }))).toContain('is behind Anna')
  expect(error(() => fresh.take('barrel', { at: 0, thick: 0.4 }))).toContain('write thick from 0.005 to 0.09')
  expect(error(() => fresh.take('cup', { at: 0, carry: 'high' as never }))).toContain('There are: upright')
  expect(error(() => fresh.take('cup', { at: 0, hand: 'both' as never }))).toContain('write left or right')
  expect(error(() => fresh.take('cup', { at: 0, facing: 'north' as never }))).toContain('in degrees')
  expect(error(() => fresh.take('cup', { at: 0, from: [0, 1] as never }))).toContain('three numbers in metres')
  expect(fresh.things).toEqual([])
})

test('the orders as data say what will happen, and what is wrong with them', () => {
  const who = createActor(anna)
  const take = tell(who, { take: { thing: 'cup', from: [-0.15, 0.85, 0.35] } }, 1)
  expect(take.text).toBe(
    'Anna takes "cup" at [-0.15, 0.85, 0.35] with the right hand from 1 s, has it at 1.9 s and carries it upright before them until { put: … }.',
  )
  const put = tell(who, { put: { thing: 'cup', to: [0, 0.85, 0.35] } }, 3)
  expect(put).toEqual({ text: 'Anna puts "cup" down at [0, 0.85, 0.35]; it stands there at 3.8 s.', ends: 3.75 })
  expect(tell(who, { take: { thing: 'cup' } }, 6).text).toContain('takes "cup" at [0, 0.85, 0.35]')
  expect(tell(who, { take: { thing: 'bag', hand: 'left', carry: 'hanging' } }, 0).text).toContain(
    'Anna has "bag" in the left hand from 0 s on, hanging from the hand',
  )
  expect(() => tell(who, { take: { thing: 'pen', place: [0, 1, 0] } as never })).toThrow(
    'take has no place. Its fields:',
  )
  expect(() => tell(who, { take: {} } as never)).toThrow('take needs thing')
  expect(() => tell(who, { put: { thing: 'bag' } } as never)).toThrow('needs to: the place')
  // Every example in the guide can be told.
  const lines = ordersGuide().split('\n')
  const examples = lines.flatMap((line) => [...line.matchAll(/\{ (?:take|put): \{.*?\} \}/g)].map(([text]) => text))
  expect(examples.length).toBe(3)
  const other = createActor(anna)
  for (const text of examples.slice(0, 2)) {
    const order = JSON.parse(text.replaceAll(/([a-z]+):/g, '"$1":')) as Order
    tell(other, order, 0)
  }
  expect(other.things).toEqual(['cup', 'bag'])
})

test('nobody bends for a place above them, and what is out of reach says how much is really missing', () => {
  const who = createActor(anna)
  const high: Vec3 = [-0.169, 1.85, 0.05]
  const has = who.take('cup', { at: 0, from: high })
  expect(far(who.thingAt('cup', has)!.at, high)).toBeLessThan(0.01)
  const hips = (t: number) => joint(anna, who.poseAt(t), 'hips')
  expect(far(hips(has), hips(0))).toBeLessThan(0.03)
  const missing = (y: number) => {
    try {
      createActor(anna).take('cup', { at: 0, from: [-0.169, y, 0.05] })
    } catch (e) {
      return Number((e as Error).message.match(/([\d.]+) m farther/)![1])
    }
    return 0
  }
  expect(missing(2)).toBeLessThan(0.2)
  expect(missing(2.2) - missing(2)).toBeCloseTo(0.2, 1)
})

test('a cup stays before somebody whose chest is bent to the floor', () => {
  const who = createActor(anna, { idle: false, manner: 'tired' })
  who.feel('sad', 1, { at: 0 })
  who.take('cup', { at: 0, hand: 'right' })
  who.take('bag', { at: 1, from: [0.25, 0.25, 0.3], carry: 'hanging', hand: 'left' })
  let before = who.thingAt('cup', 1)!.at
  for (let t = 1.01; t < 3; t += 0.01) {
    const { at, turn } = who.thingAt('cup', t)!
    expect(far(at, before)).toBeLessThan(0.04)
    expect(turned(turn, [0, 0, 1])[2]).toBeGreaterThan(0.9)
    before = at
  }
  expect(checkMotion(who).findings.filter(({ kind }) => kind === 'jump')).toEqual([])
})

test('a thing that several people take is at first where the first of them finds it, whatever their order', () => {
  const { who: first, from, to, down } = carrying(anna)
  const second = createActor(bruno, { at: [0, 0, 3.2], facing: 180 })
  second.take('cup', { at: down + 1, from: to })
  const cup = new Object3D()
  for (const actors of [
    [first, second],
    [second, first],
  ]) {
    placeThing(cup, 'cup', actors, 0)
    expect(cup.position.toArray()).toEqual([...from])
    placeThing(cup, 'cup', actors, down + 0.5)
    expect(cup.position.toArray()).toEqual([...to])
  }
  // Nobody has it yet, and the first to have it has it from nowhere: it is not shown where it will be put.
  const late = createActor(anna)
  late.take('letter', { at: 5 })
  const put = late.put('letter', { at: 6, to: [-0.1, 0.85, 0.3] })
  const reader = createActor(bruno, { at: [0, 0, 0.75], facing: 180 })
  reader.take('letter', { at: put + 1, from: [-0.1, 0.85, 0.3] })
  for (const [t, shown] of [
    [1, false],
    [5.5, true],
    [put + 0.5, true],
  ] as const) {
    placeThing(cup, 'letter', [reader, late], t)
    expect(cup.visible).toBe(shown)
  }
})

test('head and eyes go from what is taken to where it is put without a jump', () => {
  const who = createActor(anna, { idle: false })
  const has = who.take('cup', { at: 0, from: [-0.25, 0.85, 0.3] })
  who.put('cup', { at: has, to: [0.25, 0.85, 0.3] })
  for (const name of ['head', 'left_eye'] as const) {
    const j = JOINTS.indexOf(name) * 4
    const turn = (t: number) => who.poseAt(t).turns.slice(j, j + 4)
    let before = turn(0)
    for (let t = 0.002; t < has + 2; t += 0.002) {
      const now = turn(t)
      const same = Math.abs(now.reduce((sum, x, i) => sum + x * before[i]!, 0))
      expect((2 * Math.acos(Math.min(1, same)) * 180) / Math.PI).toBeLessThan(1)
      before = now
    }
  }
})

test('take and put need the second as a number', () => {
  const who = createActor(anna)
  expect(() => who.take('bag', { at: NaN })).toThrow('take "bag" needs at as a number, not NaN')
  expect(() => who.take('bag', {} as never)).toThrow('like take("bag", { at: 3, from: [x, y, z] })')
  expect(who.things).toEqual([])
  who.take('bag', { at: 0 })
  expect(() => who.put('bag', { at: Infinity, to: [0, 0.85, 0.3] })).toThrow('put "bag" needs at as a number')
  expect(() => tell(who, { put: { thing: 'bag', to: [0, 0.85, 0.3], at: NaN } })).toThrow('needs at as a number')
  expect(() => tell(who, { take: { thing: 'bag', at: NaN } })).toThrow('needs at as a number')
  expect(who.thingAt('bag', 9)!.hand).toBe('right')
})

/** Degrees something leans: its lower end forward, and away from a body on whose left it hangs. */
function leaning(who: Actor, t: number): { ahead: number; out: number } {
  const [x, y, z] = turned(who.thingAt('bag', t)!.turn, [0, 1, 0])
  const facing = (who.placeAt(t).facing * Math.PI) / 180
  const [sin, cos] = [Math.sin(facing), Math.cos(facing)]
  const degrees = (away: number) => (Math.atan2(-away, y) * 180) / Math.PI
  return { ahead: degrees(x * sin + z * cos), out: degrees(x * cos - z * sin) }
}
const withBag = (at = 0): Actor => {
  const who = createActor(anna)
  who.take('bag', { at, hand: 'left', carry: 'hanging' })
  return who
}

test('a bag swings with a walk, forward and back, little towards the leg, and hangs still again after it', () => {
  const who = withBag()
  const there = who.go({ at: 1, to: [0, 0, 4] })
  expect(Math.abs(leaning(who, 0.9).ahead)).toBeLessThan(0.5)
  const all = Array.from({ length: 200 }, (_, i) => leaning(who, 1 + (i / 200) * (there - 1)))
  const most = (list: number[]) => Math.max(...list)
  expect(most(all.map(({ ahead }) => ahead))).toBeGreaterThan(6)
  expect(most(all.map(({ ahead }) => -ahead))).toBeGreaterThan(6)
  expect(most(all.map(({ ahead }) => Math.abs(ahead)))).toBeLessThan(20)
  expect(most(all.map(({ out }) => -out))).toBeLessThan(5)
  // It goes on a little when they stand, and no longer than two seconds or so.
  expect(most([0, 0.1, 0.2, 0.3, 0.4, 0.5].map((s) => Math.abs(leaning(who, there + s).ahead)))).toBeGreaterThan(1.5)
  for (const s of [2.2, 2.5, 3, 4]) expect(Math.abs(leaning(who, there + s).ahead)).toBeLessThan(0.7)
  // From one frame to the next it goes on without a jump.
  for (let t = 1; t < there + 1; t += 1 / 60) {
    expect(Math.abs(leaning(who, t + 1 / 60).ahead - leaning(who, t).ahead)).toBeLessThan(2.5)
  }
})

test('a swing is the same to the last bit whatever was asked before, also of people who look at each other', () => {
  const both = () => {
    const [one, two] = [withBag(), createActor(bruno, { at: [2, 0, 3], facing: 200 })]
    two.take('sack', { at: 0, hand: 'right', carry: 'hanging', by: [0, 0.5, 0] })
    one.go({ at: 1, to: [0, 0, 4] })
    two.go({ at: 1.5, to: [2, 0, 0], gait: 'run' })
    one.look((t) => two.thingAt('sack', t)!.at, { at: 2 })
    two.look((t) => one.thingAt('bag', t)!.at, { at: 1 })
    return { one, two }
  }
  const now = ({ one, two }: ReturnType<typeof both>, t: number) => [
    one.thingAt('bag', t),
    two.thingAt('sack', t),
    one.poseAt(t),
  ]
  const seconds = [0, 1.2, 2.01, 2.04, 3.337, 4.1, 5, 7.5]
  const people = both()
  const first = seconds.map((t) => now(people, t))
  const others = both()
  const back = seconds.toReversed().map((t) => now(others, t))
  expect(back.toReversed()).toEqual(first)
  // Again, and alone: a second that nobody else was asked for before.
  seconds.forEach((t, i) => {
    expect(now(people, t)).toEqual(first[i]!)
    expect(now(both(), t)).toEqual(first[i]!)
  })
})

test('an order told later counts for a swing that was asked for before, whoever it is told to', () => {
  const lamp = createActor(bruno, { at: [3, 0, 2] })
  const told = (asks: boolean) => {
    const other = createActor(bruno, { at: [3, 0, 2] })
    const who = withBag()
    who.reach((t) => other.headAt(t), { at: 0, hand: 'left' })
    if (asks) who.thingAt('bag', 3)
    other.go({ at: 1, to: [-2, 0, 2] })
    if (asks) who.thingAt('bag', 3)
    who.go({ at: 1, to: [0, 0, 1] })
    return who.thingAt('bag', 3)
  }
  expect(told(true)).toEqual(told(false))
  // An order that is refused changes nothing.
  const who = withBag()
  who.go({ at: 1, to: [0, 0, 3] })
  const before = who.thingAt('bag', 2.5)
  expect(() => who.take('cup', { at: 2, from: lamp.headAt(0) })).toThrow('farther than')
  expect(who.thingAt('bag', 2.5)).toEqual(before)
})

test('a swing begins when the thing is in the hand and ends where it is put', () => {
  // Taken in the middle of a walk it hangs still at first.
  const late = withBag(2.5)
  late.go({ at: 1, to: [0, 0, 5] })
  expect(leaning(late, 2.5).ahead).toBeCloseTo(0, 5)
  expect(Math.max(...[2.8, 3, 3.2, 3.4, 3.6].map((t) => Math.abs(leaning(late, t).ahead)))).toBeGreaterThan(4)

  const who = createActor(anna)
  const by: Vec3 = [0, 0.34, 0]
  const from: Vec3 = [0.25, 0, 0.3]
  const has = who.take('bag', { at: 0, from, by, carry: 'hanging', thick: 0.02 })
  expect(far(who.thingAt('bag', has)!.at, from)).toBeLessThan(0.01)
  const there = who.go({ at: has, to: [0, 0, 3] })
  const to: Vec3 = [0.25, 0, 3.3]
  const down = who.put('bag', { at: there, to })
  const last = who.thingAt('bag', down - 1e-4)!
  expect(far(last.at, to)).toBeLessThan(0.01)
  expect(turned(last.turn, [0, 1, 0])[1]).toBeGreaterThan(0.99999)
})

test('a bag hangs down from a hand that is raised, and does not spin there', () => {
  const who = withBag()
  who.gesture('wave', { at: 1, hand: 'left' })
  who.point([0.3, 1.4, 3], { at: 5, hand: 'left' })
  const ahead = (t: number) => turned(who.thingAt('bag', t)!.turn, [0, 0, 1])
  for (let t = 0.9; t < 8; t += 1 / 60) {
    expect(turned(who.thingAt('bag', t)!.turn, [0, 1, 0])[1]).toBeGreaterThan(0.9)
    expect(far(ahead(t), ahead(t + 1 / 60))).toBeLessThan(0.15)
  }
})

test('an order that asks where a swinging thing is gets it as it is by then, whatever was asked before', () => {
  const going = (asks: boolean) => {
    const who = withBag()
    if (asks) who.thingAt('bag', 3)
    const there = who.go({ at: 1, to: [0, 0, 2], facing: (t) => who.thingAt('bag', t)!.at })
    return [there, who.placeAt(6)]
  }
  expect(going(true)).toEqual(going(false))
  const watching = (asks: boolean) => {
    const [who, other] = [withBag(), createActor(bruno, { at: [0.5, 0, 1] })]
    who.reach((t) => other.headAt(t), { at: 0, hand: 'left' })
    if (asks) who.thingAt('bag', 4)
    const there = other.go({ at: 1, to: [0.5, 0, 3], facing: (t) => who.thingAt('bag', t)!.at })
    return [there, other.placeAt(8)]
  }
  expect(watching(true)).toEqual(watching(false))
})

test('nothing swings before the hand moves, and nobody is asked for a second to come', () => {
  const who = createActor(anna, { idle: false })
  who.take('bag', { at: 0, hand: 'left', carry: 'hanging' })
  who.pose('squat', { at: 1, blend: 0 })
  for (const t of [0.9, 0.97, 0.99, 0.9999]) expect(Math.abs(leaning(who, t).ahead)).toBeLessThan(1e-6)
  expect(Math.abs(leaning(who, 1.05).ahead)).toBeGreaterThan(5)

  let latest = 0
  const reaching = withBag()
  reaching.reach((t) => ((latest = Math.max(latest, t)), [0.3, 1, 0.3]), { at: 0, hand: 'left' })
  for (const t of [1, 1.1, 2.01, 2.3, 4.7]) {
    latest = 0
    reaching.thingAt('bag', t)
    expect(latest).toBe(t)
  }
})

test('of a long film only the places near the last ones are kept', () => {
  let made = 0
  const at = looksAt({} as Hold, 'whole', (t) => (made++, [t, 0, 0]))
  for (let look = 0; look < 3000; look++) for (const back of [0, 45, 91]) if (look >= back) at(look - back)
  expect(made).toBe(3000)
  // The first ones were dropped: they are made again, and are the same.
  expect(at(0)).toEqual([0, 0, 0])
  expect(at(2500)).toEqual([2500 / 30, 0, 0])
  expect(made).toBe(3002)
})

test('an empty hand gets to a thing on a shelf and leaves it over the edge of the board, not through it', () => {
  for (const figure of [anna, bruno]) {
    const who = createActor(figure, { idle: false })
    const tall = figure.measures.height
    const [high, away] = [0.8 * tall, 0.25 * tall]
    const at: Vec3 = [-0.15, high, away]
    const has = who.take('cup', { at: 0, from: at, by: [0, 0.05, 0], thick: 0.07, hand: 'right' })
    const down = who.put('cup', { at: has + 1, to: at })
    for (let t = 0; t < down + 1; t += 1 / 60) {
      if (t > has && t < down) continue
      for (const finger of ['thumb', 'index', 'middle', 'ring', 'pinky'] as const) {
        const [, y, z] = joint(figure, who.poseAt(t), `right_hand_${finger}_4`)
        // Beyond the front edge a tip grazes the board at most; it was up to 28 cm under its top once.
        if (z > away - 0.13) expect(y, `${figure.name}, ${finger} at ${t} s`).toBeGreaterThan(high - 0.02)
      }
    }
  }
})

test('a bag can be asked for at any second, however far off', () => {
  const who = createActor(anna)
  who.take('bag', { at: 0, hand: 'left', carry: 'hanging' })
  const soon = who.thingAt('bag', 60)!.at
  for (const t of [1e9, 1e15, 1e300]) {
    const { at } = who.thingAt('bag', t)!
    expect(at.every(Number.isFinite)).toBe(true)
    expect(far(at, soon)).toBeLessThan(0.1)
  }
})
