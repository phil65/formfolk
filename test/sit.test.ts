// Seats: what a figure says of itself decides how high its hips are on one, and legs that are too short hang from it.
import { expect, test } from 'bun:test'
import { parse } from 'yaml'
import { type Actor, createActor } from '../src/act'
import { buildFigure, type Figure, jointsOf, packFigure, posed, unpackFigure } from '../src/figure'
import { JOINTS } from '../src/model'
import { EXAMPLES, readPerson } from '../src/person'
import { buildPuppet } from '../src/puppet'
import { model } from './body'

const example = (name: string) =>
  EXAMPLES.map(({ text }) => readPerson(parse(text))).find((person) => person.name === name)!
const [anna, bruno] = ['Anna', 'Bruno'].map((name) => buildFigure({ ...example(name), wear: [] }, model)) as [
  Figure,
  Figure,
]
const puppet = (name: string) => buildPuppet(example(name))

const NAMES = ['hips', 'left_leg', 'left_knee', 'left_foot', 'right_foot', 'left_hand', 'head'] as const
const placesOf = (figure: Figure, actor: Actor, t: number) => {
  const places = jointsOf(figure, actor.poseAt(t))
  const at = (name: (typeof NAMES)[number]) => {
    const j = JOINTS.indexOf(name) * 3
    return [places[j]!, places[j + 1]!, places[j + 2]!] as const
  }
  return Object.fromEntries(NAMES.map((name) => [name, at(name)])) as Record<
    (typeof NAMES)[number],
    readonly [number, number, number]
  >
}
const lowest = (figure: Figure, actor: Actor, t: number) =>
  Math.min(
    ...figure.parts.map((part) =>
      posed(figure, part, actor.poseAt(t)).reduce((low, y, i) => (i % 3 === 1 ? Math.min(low, y) : low), 9),
    ),
  )

/** Nothing jumps: metres a second and metres a second² from frame to frame, from before they sit down to after they stand. */
function evenly(figure: Figure, actor: Actor, until: number, most = { speed: 1.3, push: 15 }) {
  const step = 1 / 50
  const frames = Array.from({ length: Math.ceil(until / step) }, (_, i) => placesOf(figure, actor, i * step))
  for (const name of ['hips', 'left_foot', 'left_knee'] as const) {
    const speeds = frames.slice(1).map((now, i) => now[name].map((x, a) => (x - frames[i]![name][a]!) / step))
    speeds.forEach((speed, i) => {
      expect(Math.hypot(...speed), `${name} at ${i * step}`).toBeLessThan(most.speed)
      const before = speeds[i - 1] ?? speed
      expect(Math.hypot(...speed.map((x, a) => (x - before[a]!) / step)), `${name} at ${i * step}`).toBeLessThan(
        most.push,
      )
    })
  }
}

test('a puppet sits on a chair of 0.45 m, its legs hanging, and gets up again without a jump', () => {
  for (const name of ['Anna', 'Bruno']) {
    const figure = puppet(name)
    const actor = createActor(figure, { idle: false })
    const seated = actor.sit({ at: 0.5, height: 0.45, until: 3 })
    const sits = placesOf(figure, actor, seated + 0.5)
    expect(Math.abs(sits.left_leg[1] - 0.45 - figure.measures.seat!)).toBeLessThan(0.01)
    // The thighs are level, the shins hang down from the knees, the soles are off the floor.
    expect(Math.abs(sits.left_knee[1] - sits.left_leg[1])).toBeLessThan(0.02)
    expect(Math.abs(sits.left_foot[2] - sits.left_knee[2])).toBeLessThan(0.02)
    expect(lowest(figure, actor, seated + 0.5)).toBeGreaterThan(0.1)
    // Short arms are beside the hips, not in the belly.
    expect(sits.left_hand[0]).toBeGreaterThan(sits.left_leg[0] + 0.05)
    evenly(figure, actor, actor.busyUntil + 0.3)
    for (let t = 0; t < actor.busyUntil + 0.2; t += 0.2) expect(lowest(figure, actor, t)).toBeGreaterThan(-0.006)
    const [first, last] = [placesOf(figure, actor, 0), placesOf(figure, actor, actor.busyUntil)]
    for (const at of ['hips', 'left_foot'] as const) {
      first[at].forEach((x, a) => expect(Math.abs(x - last[at][a]!)).toBeLessThan(1e-6))
    }
  }
})

test('without a height a puppet sits on a seat its thighs lie level on, both feet on the floor', () => {
  const figure = puppet('Pip')
  const actor = createActor(figure, { idle: false })
  const seated = actor.sit({ at: 0 })
  const [stood, sits] = [placesOf(figure, actor, 0), placesOf(figure, actor, seated + 0.5)]
  expect(Math.abs(sits.left_knee[1] - sits.left_leg[1])).toBeLessThan(0.03)
  sits.left_foot.forEach((x, a) => expect(Math.abs(x - stood.left_foot[a]!)).toBeLessThan(0.003))
})

test('a grown person on a chair sits as ever: the places are those from before a figure had a measure for it, the hands with the shoulders', () => {
  const was = {
    Anna: [
      [1, [0, 0.7508, -0.1342], [0.0925, 0.4157, 0.1295], [0.1366, 0.671, 0.0819]],
      [1.5, [0, 0.5735, -0.3363], [0.0937, 0.4451, 0.0554], [0.1303, 0.5912, -0.1018]],
      [3, [0, 0.5577, -0.3544], [0.0938, 0.4468, 0.0494], [0.13, 0.5865, -0.1134]],
      [4.7, [0, 0.6229, -0.28], [0.0933, 0.4335, 0.0903], [0.1313, 0.603, -0.0415]],
    ],
    Bruno: [
      [1, [0, 0.8326, -0.1512], [0.1049, 0.4757, 0.1652], [0.1536, 0.7567, 0.0902]],
      [1.5, [0, 0.5936, -0.3767], [0.1068, 0.5156, 0.0741], [0.142, 0.6396, -0.1246]],
      [3, [0, 0.5722, -0.3969], [0.107, 0.5183, 0.0652], [0.1416, 0.6325, -0.1393]],
      [4.7, [0, 0.6601, -0.3139], [0.106, 0.4987, 0.1198], [0.1434, 0.6579, -0.0521]],
    ],
  } satisfies Record<string, [number, ...number[][]][]>
  for (const figure of [anna, bruno]) {
    expect(figure.measures.seat).toBeUndefined()
    const actor = createActor(figure, { idle: false })
    actor.sit({ at: 0.5, height: 0.45, until: 4 })
    for (const [t, hips, knee, hand] of was[figure.name as keyof typeof was]) {
      const now = placesOf(figure, actor, t)
      hips.forEach((x, a) => expect(now.hips[a]).toBeCloseTo(x, 3))
      knee.forEach((x, a) => expect(now.left_knee[a]).toBeCloseTo(x, 3))
      hand.forEach((x, a) => expect(now.left_hand[a]).toBeCloseTo(x, 3))
    }
  }
})

test('on a bar stool the legs of a grown person hang too', () => {
  const actor = createActor(anna, { idle: false })
  const seated = actor.sit({ at: 0.5, height: 0.85, until: 3 })
  const sits = placesOf(anna, actor, seated + 0.5)
  expect(Math.abs(sits.left_leg[1] - 0.85 - 0.083)).toBeLessThan(0.01)
  for (const foot of [sits.left_foot, sits.right_foot]) expect(foot[1]).toBeGreaterThan(0.4)
  evenly(anna, actor, actor.busyUntil + 0.3)
})

test('on a seat higher than the hips they rise first and then go back, not through its edge, and nothing snaps', () => {
  for (const [figure, height] of [
    [puppet('Anna'), 0.85],
    [anna, 1.2],
  ] as const) {
    const actor = createActor(figure, { idle: false })
    actor.sit({ at: 0.2, height, until: 3 })
    const [stood, sits] = [placesOf(figure, actor, 0).left_leg, placesOf(figure, actor, 2.5).left_leg]
    for (let t = 0; t < actor.busyUntil; t += 0.02) {
      const { left_leg: hip, head } = placesOf(figure, actor, t)
      const back = (hip[2] - stood[2]) / (sits[2] - stood[2])
      if (back > 0.1) expect(sits[1] - hip[1], `${figure.model} at ${t}`).toBeLessThan(0.02)
      // Who looks at them looks where the head is; it bows, which the first pass leaves out.
      expect(Math.abs(actor.headAt(t)[1] - figure.measures.eyeHeight - (head[1] - headUp(figure)))).toBeLessThan(0.16)
    }
    evenly(figure, actor, actor.busyUntil + 0.3, { speed: 2.4, push: 21 })
  }
})
const headUp = (figure: Figure) => figure.skeleton.joints[JOINTS.indexOf('head')]!.rest[1]

test('a foot without room to hang stands on what is under it', () => {
  // The lowest that feet are over the ground.
  const feet = (figure: Figure, actor: Actor, t: number, ground: (z: number) => number) => {
    const { joints, skinning } = figure.skeleton
    return Math.min(
      ...figure.parts.flatMap((part) => {
        const at = posed(figure, part, actor.poseAt(t))
        return Array.from({ length: at.length / 3 }, (_, v) =>
          /foot|toe/.test(joints[skinning[part.joints[v * 4]!]!.follows]!.name)
            ? at[v * 3 + 1]! - ground(at[v * 3 + 2]!)
            : 9,
        )
      }),
    )
  }
  // As low as they sit usually, but so far behind them that the feet do not stay where they stood.
  const low = createActor(puppet('Anna'), { idle: false })
  low.sit({ at: 0, on: { at: [0, 0.21, -0.41], facing: 0 }, until: 3 })
  for (const t of [0.6, 1, 1.65, 2.5, 3.6]) {
    expect(feet(puppet('Anna'), low, t, () => 0)).toBeGreaterThan(-0.001)
  }
  const step = (z: number) => (z > 0.02 ? 0.5 : 0)
  const pip = buildFigure({ ...example('Pip'), wear: [] }, model)
  const actor = createActor(pip, { idle: false, ground: (_x, z) => step(z) })
  actor.sit({ at: 0, height: 0.75 })
  expect(feet(pip, actor, 2.5, step)).toBeGreaterThan(-0.001)
})

test('on a seat that stands askew the shins hang straight down from the knees', () => {
  for (const [figure, height] of [
    [puppet('Anna'), 0.45],
    [anna, 0.9],
  ] as const) {
    const back = 0.88 * (figure === anna ? 0.403 : 0.193)
    for (const facing of [30, -30]) {
      const actor = createActor(figure, { idle: false })
      const [dx, dz] = [Math.sin((facing * Math.PI) / 180), Math.cos((facing * Math.PI) / 180)]
      actor.sit({ at: 0, on: { at: [-dx * back, height, -dz * back], facing } })
      const places = jointsOf(figure, actor.poseAt(2.5))
      for (const side of ['left', 'right'] as const) {
        const [knee, foot] = [JOINTS.indexOf(`${side}_knee`) * 3, JOINTS.indexOf(`${side}_foot`) * 3]
        for (const a of [0, 2]) expect(Math.abs(places[knee + a]! - places[foot + a]!)).toBeLessThan(0.005)
      }
    }
  }
})

test('arms far too short for the thighs rest beside the hips, all others lie on them', () => {
  const hand = (arm: number) => {
    const man = buildFigure({ body: { build: 'man', height: 1.9, arm }, wear: [] }, model)
    const actor = createActor(man, { idle: false })
    const { left_hand, left_leg } = placesOf(man, actor, actor.sit({ at: 0, height: 0.45 }) + 0.5)
    return { aside: left_hand[0] - left_leg[0], ahead: left_hand[2] - left_leg[2] }
  }
  const [short, usual] = [hand(0.5), hand(0.58)]
  expect(short.aside).toBeGreaterThan(usual.aside + 0.05)
  expect(short.ahead).toBeLessThan(usual.ahead - 0.05)
})

test('however much seat a figure has, one without a height is over the floor', () => {
  const figure = puppet('Anna')
  const actor = createActor({ ...figure, measures: { ...figure.measures, seat: 0.5 } }, { idle: false })
  const seated = actor.sit({ at: 0 })
  expect(placesOf(figure, actor, seated + 0.5).left_leg[1]).toBeGreaterThan(0.5)
})

test('the measure of the seat goes through the pack, and a packed figure without it sits as a grown person', () => {
  const figure = puppet('Anna')
  expect(unpackFigure(packFigure(figure)).measures.seat).toBe(figure.measures.seat!)
  const { seat: _, ...measures } = figure.measures
  const old = unpackFigure(packFigure({ ...figure, measures }))
  expect('seat' in old.measures).toBe(false)
  const actor = createActor(old, { idle: false })
  const seated = actor.sit({ at: 0, height: 0.2 })
  const thigh = 0.085 * ((2 * 0.193) / 0.8)
  expect(Math.abs(placesOf(old, actor, seated + 0.5).left_leg[1] - 0.2 - thigh)).toBeLessThan(0.01)
})
