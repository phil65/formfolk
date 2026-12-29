// What `checkMotion` says about made-up faults, and that it says nothing about what formfolk itself makes.
import { expect, test } from 'bun:test'
import {
  type Actor,
  type ActorOptions,
  checkMotion,
  createActor,
  GAITS,
  GESTURE_NAMES,
  makeGesture,
  rigOf,
  tell,
} from '../src/act'
import { buildFigure } from '../src/figure'
import { EXAMPLE_PEOPLE } from '../src/person/examples'
import { model } from './body'

const people = EXAMPLE_PEOPLE.map((person) => buildFigure(person, model))
const anna = people[0]!
const slope = (_x: number, z: number) => 0.4 * z
const stairs = (_x: number, z: number) => 0.17 * Math.floor(z / 0.3)

function checked(tells: (actor: Actor) => unknown, options?: ActorOptions) {
  const actor = createActor(anna, options)
  tells(actor)
  return checkMotion(actor).findings
}
const kinds = (tells: (actor: Actor) => unknown, options?: ActorOptions) => [
  ...new Set(checked(tells, options).map(({ kind, part }) => `${kind} ${part}`)),
]

/** Nothing is said about any of the example people, idle ones included. */
function silent(ways: Record<string, (actor: Actor) => unknown>, options?: ActorOptions, step?: number) {
  for (const figure of people) {
    for (const [name, tells] of Object.entries(ways)) {
      const actor = createActor(figure, options)
      tells(actor)
      const { ok, findings } = checkMotion(actor, step ? { step } : {})
      expect(
        findings.map(({ message }) => message),
        `${figure.name}, ${name}`,
      ).toEqual([])
      expect(ok).toBe(true)
    }
  }
}
const WAYS: Record<string, (actor: Actor) => unknown> = {
  ...Object.fromEntries(
    (Object.keys(GAITS) as (keyof typeof GAITS)[]).map((gait) => [
      gait,
      (actor: Actor) => actor.go({ at: 0, to: [1, 0, 4], via: [[0, 0, 2]], gait }),
    ]),
  ),
  // Far enough for full speed, and round a bend.
  'a run, far': (actor) => actor.go({ at: 0, to: [0, 0, 14], gait: 'run' }),
  'a sprint, far': (actor) => actor.go({ at: 0, to: [8, 0, 24], via: [[0, 0, 14]], gait: 'sprint' }),
  back: (actor) => actor.go({ at: 0, to: [0, 0, -1.5], turn: false }),
  aside: (actor) => actor.go({ at: 0, to: [1, 0, 0], turn: false }),
  'behind them': (actor) => actor.go({ at: 0, to: [-0.5, 0, -2], facing: 90 }),
  turn: (actor) => actor.turn({ at: 0, to: 180 }),
}

test('silent: every gait, steps back and aside, turns', () => silent(WAYS), 60_000)

test('silent: the same with fewer looks', () => silent(WAYS, {}, 1 / 30), 60_000)

test('silent: sitting down and getting up, and every gesture, standing, going and seated', () => {
  silent({
    sit: (actor) => actor.sit({ at: 0, until: 2.5 }),
    'high seat': (actor) => actor.sit({ at: 0, height: 0.7, until: 2.5 }),
    gestures: (actor) => {
      let at = 0
      for (const name of GESTURE_NAMES) at = actor.gesture(name, { at, hand: 'left' })
      for (const name of GESTURE_NAMES) at = actor.gesture(name, { at })
    },
    'waves on the way': (actor) => {
      actor.go({ at: 0, to: [0, 0, 4] })
      actor.gesture('wave', { at: 1 })
    },
    'claps on a seat': (actor) => actor.gesture('clap', { at: actor.sit({ at: 0 }) }),
  })
}, 60_000)

test('silent: on a slope and on stairs, where swinging feet know nothing of the edges', () => {
  const some = { walk: WAYS.walk!, run: WAYS.run!, back: WAYS.back!, turn: WAYS.turn! }
  silent(some, { ground: slope })
  silent(some, { ground: stairs })
}, 60_000)

test('a pose over a walk: feet slide, with how far, when, and what to do', () => {
  const findings = checked((actor) => {
    actor.go({ at: 0, to: [0, 0, 4] })
    actor.pose('stand', { at: 1, until: 2.5 })
  })
  for (const part of ['left foot', 'right foot'] as const) {
    const slide = findings.find((one) => one.kind === 'slide' && one.part === part)!
    expect(slide.unit).toBe('cm')
    expect(slide.amount).toBeGreaterThan(60)
    expect(slide.from).toBeGreaterThan(0.9)
    expect(slide.until).toBeLessThan(3)
    expect(slide.message).toMatch(
      /slides \d+(\.\d)? cm over the ground from .* a pose puts the feet .* or leave it out/,
    )
  }
})

test('a gesture that moves a standing leg slides as well, and is named as the reason', () => {
  const made = makeGesture(rigOf(anna), {
    seconds: 2,
    keys: [0.4, 0.6].map((at) => ({ at, turns: { left_leg: [0, 0, 12] as const } })) as never,
  })
  const slide = checked((actor) => actor.gesture(made, { at: 0 })).find(({ kind }) => kind === 'slide')
  expect(slide?.part).toBe('left foot')
  expect(slide?.message).toMatch(/Leave the legs out of the gesture/)
})

test('a pose on a slope: feet under the ground', () => {
  const found = checked((actor) => actor.pose('stand', { at: 0, blend: 0 }), { ground: slope })
  expect(found.map(({ kind, part }) => `${kind} ${part}`).sort()).toEqual(['ground left foot', 'ground right foot'])
  expect(found[0]!.amount).toBeGreaterThan(3)
  expect(found[0]!.amount).toBeLessThan(10)
  // On level ground the same is fine: they begin in it.
  expect(kinds((actor) => actor.pose('stand', { at: 0, blend: 0 }))).toEqual([])
})

test('jumps: a hand that is elsewhere at once, and the whole body as one finding', () => {
  const hand = checked((actor) =>
    actor.reach((t) => (t < 2 ? [-0.3, 1.2, 0.3] : [-0.3, 1, 0.3]), { at: 1, until: 3, hand: 'right' }),
  )
  expect(hand.map(({ kind, part }) => `${kind} ${part}`)).toEqual(['jump right hand'])
  expect(hand[0]!.amount).toBeGreaterThan(15)
  expect(hand[0]!.amount).toBeLessThan(25)
  expect(Math.abs(hand[0]!.from - 2)).toBeLessThan(0.05)
  expect(kinds((actor) => actor.pose('squat', { at: 1, blend: 0 }))).toEqual(['jump hips'])
  // A wave in a tenth of a second.
  expect(kinds((actor) => actor.gesture('wave', { at: 1, until: 1.1 }))).toEqual(['jump right hand'])
})

test('a reach that is too far says how much is missing, one that is not says nothing', () => {
  const [far, ...more] = checked((actor) => actor.reach([0.3, 1.2, 1.5], { at: 1, until: 3 }))
  expect(more).toEqual([])
  expect(far).toMatchObject({ kind: 'reach', part: 'left hand', from: 1.5, until: 3, unit: 'cm' })
  expect(far!.message).toMatch(/does not get to \[0.3, 1.2, 1.5\] .* cm are missing.*the arm is \d+(\.\d)? cm long/)
  expect(far!.amount).toBeGreaterThan(90)
  expect(kinds((actor) => actor.reach([0.3, 1.2, 0.35], { at: 1, until: 3 }))).toEqual([])
  // Without an end the hand stays behind when they go.
  const left = checked((actor) => {
    actor.reach([0.3, 1.2, 0.35], { at: 0 })
    actor.go({ at: 1, to: [0, 0, 3] })
  })
  expect(left.map(({ kind }) => kind)).toEqual(['reach'])
  expect(left[0]!.message).toMatch(/or an until/)
})

test('a reach that ends before the hand is there', () => {
  const [short] = checked((actor) => actor.reach([0.3, 1.2, 0.35], { at: 1, until: 1.2 }))
  expect(short).toMatchObject({ kind: 'reach', part: 'left hand' })
  expect(short!.message).toMatch(/when its reach ends at 1.2 s: .* Write until: 2 or later/)
  // Just short of the half second a hand takes, and far out of reach: still said, with both reasons.
  const [far] = checked((actor) => actor.reach([0.3, 1.2, 10], { at: 1, until: 1.45 }))
  expect(far).toMatchObject({ kind: 'reach', part: 'left hand' })
  expect(far!.message).toMatch(/Write until: 2 or later, and a place within the arm's length/)
})

test('a hand in the own head or trunk', () => {
  expect(kinds((actor) => actor.reach([0, 1.55, 0.03], { at: 1, until: 3, hand: 'right' }))).toEqual([
    'inside right hand',
  ])
  const [belly] = checked((actor) => actor.reach([0, 1.1, 0], { at: 1, until: 3, hand: 'left' }))
  expect(belly).toMatchObject({ kind: 'inside', part: 'left hand' })
  expect(belly!.message).toMatch(/inside their own trunk/)
})

test('two orders for one arm: which one does not show, and when', () => {
  const [clash, ...more] = checked((actor) => {
    actor.reach([-0.3, 1.2, 0.35], { at: 1, hand: 'right' })
    actor.gesture('wave', { at: 2 })
  })
  expect(more).toEqual([])
  expect(clash).toMatchObject({ kind: 'clash', part: 'right hand', from: 2, until: 4.4, amount: 2.4, unit: 's' })
  expect(clash!.message).toMatch(/only the reach shows.*hand: "left"/)
  const posed = checked((actor) => {
    actor.pose('stand', { at: 0, blend: 0 })
    actor.gesture('wave', { at: 2 })
  })
  expect(posed.map(({ kind }) => kind)).toEqual(['clash'])
  expect(posed[0]!.message).toMatch(/pose: "none"/)
})

test('one hand for each, one after the other, or a point from a hand at rest: no clash', () => {
  const near = [-0.3, 1.2, 0.35] as const
  const fine: ((actor: Actor) => unknown)[] = [
    (actor) => actor.reach([...near], { at: 1, hand: 'right' }).gesture('wave', { at: 2, hand: 'left' }),
    (actor) => actor.reach([...near], { at: 0, until: 2, hand: 'right' }).gesture('wave', { at: 2 }),
    (actor) => actor.reach([...near], { at: 0, hand: 'right' }).point([-2, 1.2, 2], { at: 2, hand: 'right' }),
  ]
  for (const tells of fine) expect(kinds(tells)).toEqual([])
})

test('the span: what is outside of it is not said, and what was told without an end is looked at too', () => {
  const actor = createActor(anna)
  tell(actor, { reach: { to: [0.3, 1.2, 1.5], at: 4, hand: 'left' } })
  expect(checkMotion(actor, { until: 3 }).ok).toBe(true)
  expect(checkMotion(actor).findings).toHaveLength(1)
  expect(checkMotion(actor).measured).toMatch(/^Anna from 0 s to 5 s, looked at 301 times/)
  expect(checkMotion(createActor(anna)).ok).toBe(true)
})

test('what can not be checked is an error that says what to write', () => {
  const actor = createActor(anna)
  expect(() => checkMotion(actor, { from: 3, until: 2 })).toThrow(/until after from/)
  expect(() => checkMotion(actor, { step: 0.5 })).toThrow(/up to 1\/30/)
  expect(() => checkMotion(actor, { until: 1e6 })).toThrow(/shorter span/)
  expect(() => checkMotion({ ...actor })).toThrow(/not a copy/)
})
