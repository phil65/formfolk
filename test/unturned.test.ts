// Steps back and aside, and how a turn goes over into a walk, in numbers.
import { expect, test } from 'bun:test'
import { type Actor, createActor, MANNERS, type Order, ordersGuide, rigOf, tell } from '../src/act'
import { Legs } from '../src/act/legs'
import { footGap, footRoom, type Swing, standing, standWidth } from '../src/act/steps'
import { buildFigure, type Figure, jointsOf } from '../src/figure'
import { JOINTS } from '../src/model'
import { model } from './body'

type Place = [number, number, number]
const people = [
  buildFigure({ name: 'Anna', body: { build: 'woman' } }, model),
  buildFigure({ name: 'Bruno', body: { build: 'man', height: 1.9 } }, model),
]
const FRAME = 1 / 120
const SIDES = ['left', 'right'] as const
/** Behind, beside, both at once, and nearly straight behind; near and far. */
const PLACES: Place[] = [
  ...([
    [0, 0, -0.1],
    [0, 0, -0.5],
    [0, 0, -3],
    [0.3, 0, 0],
    [-0.5, 0, 0],
  ] as Place[]),
  ...([
    [1.5, 0, 0],
    [-0.8, 0, -0.8],
    [-0.2, 0, -2],
    [1, 0, 1],
  ] as Place[]),
]

const lerp = (a: number, b: number, share: number) => a + (b - a) * share
const still = (figure: Figure) => createActor(figure, { idle: false })
/** Every step of a way from the origin that nobody turns for, in order, and when it ends. */
function stepsOf(figure: Figure, to: Place, turn?: boolean) {
  const legs = new Legs(rigOf(figure), MANNERS.calm, () => 0, { x: 0, z: 0, heading: 0 }, 'Somebody')
  const ends = legs.go(0, [[to[0], to[2]]], { gait: 'walk', turn })
  const steps = SIDES.flatMap((side) => legs.swings[side].map((swing) => ({ side, ...swing })))
  return { legs, ends, steps: steps.sort((a, b) => a.times[1] - b.times[1]) }
}
const across = ({ from, to }: Swing) => to.ankle[0] - from.ankle[0]
const along = ({ from, to }: Swing) => to.ankle[2] - from.ankle[2]
/** The most the hips change their speed from one frame to the next, in metres a second. */
function jerk(actor: Actor, until: number): number {
  const roots = Array.from({ length: Math.ceil(until / FRAME) }, (_, k) => actor.poseAt(k * FRAME).root)
  let most = 0
  for (let k = 2; k < roots.length; k++) {
    const [a, b, c] = [roots[k - 2]!, roots[k - 1]!, roots[k]!]
    most = Math.max(most, Math.hypot(...[0, 1, 2].map((axis) => (c[axis]! - 2 * b[axis]! + a[axis]!) / FRAME)))
  }
  return most
}

test('a place up to half a metre behind or beside them is stepped to, a farther one is turned to', () => {
  for (const figure of people) {
    const gone = (to: Place, o: { turn?: boolean; facing?: number; gait?: 'run'; via?: Place[] } = {}) => {
      const actor = still(figure)
      const ends = actor.go({ at: 0, to, ...o })
      const { at, facing } = actor.placeAt(ends)
      expect(Math.hypot(at[0] - to[0], at[2] - to[2])).toBeLessThan(1e-6)
      return Math.round(((facing % 360) + 360) % 360)
    }
    for (const to of [
      [0, 0, -0.5],
      [0.5, 0, 0],
      [-0.3, 0, -0.3],
    ] as Place[])
      expect(gone(to)).toBe(0)
    expect(gone([0, 0, -0.52])).toBe(180)
    expect(gone([0.52, 0, 0])).toBe(90)
    expect(gone([0, 0, -0.4], { turn: true })).toBe(180)
    expect(gone([0, 0, -3], { turn: false })).toBe(0)
    expect(gone([0, 0, -0.4], { gait: 'run' })).toBe(180)
    expect(gone([0, 0, -0.4], { via: [[0.3, 0, 0]] })).not.toBe(0)
    // Ahead is walked as ever.
    expect(gone([0.1, 0, 0.4])).toBe(14)
    expect(gone([0.1, 0, 2], { turn: false })).toBe(0)
    // Who shall look that way there turns first; who shall not steps, and turns then.
    const far = (facing: number) => {
      const actor = still(figure)
      const ends = actor.go({ at: 0, to: [0.4, 0, 0], facing })
      const half = Array.from({ length: 400 }, (_, i) => (i * ends) / 400).find((t) => actor.placeAt(t).at[0] > 0.2)!
      return [Math.round(actor.placeAt(half).facing), Math.round(actor.placeAt(ends).facing)]
    }
    expect(far(90)).toEqual([90, 90])
    expect(far(-90)).toEqual([0, -90])
  }
})

test('they face the same all the way and stand there with their feet as always', () => {
  for (const figure of people) {
    for (const [x, , z] of PLACES) {
      const actor = createActor(figure, { idle: false, at: [1, 0, 2], facing: 90 })
      // The same places for somebody who faces +x: their left is -z.
      const to: Place = [1 + z, 0, 2 - x]
      const ends = actor.go({ at: 1, to, turn: false })
      for (let t = 1; t <= ends; t += 0.1) expect(actor.placeAt(t).facing).toBeCloseTo(90, 9)
      const rests = createActor(figure, { idle: false, at: to, facing: 90 })
      const [now, then] = [jointsOf(figure, actor.poseAt(ends + 0.3)), jointsOf(figure, rests.poseAt(0))]
      for (let i = 0; i < now.length; i++) expect(Math.abs(now[i]! - then[i]!)).toBeLessThan(1e-3)
    }
  }
})

test('one foot stands still while the other steps, shoes keep apart, and legs reach their feet', () => {
  for (const figure of people) {
    const rig = rigOf(figure)
    for (const to of PLACES) {
      const { legs, ends } = stepsOf(figure, to, false)
      const actor = still(figure)
      actor.go({ at: 0, to, turn: false })
      for (let t = 0; t < ends; t += 2 * FRAME) {
        const [left, right] = [legs.foot('left', t), legs.foot('right', t)]
        expect(footGap(rig, left, right)).toBeGreaterThan(footRoom(rig))
        expect(Math.min(left.air, right.air)).toBeLessThan(1e-9)
        const places = jointsOf(figure, actor.poseAt(t))
        for (const [side, foot] of [
          ['left', left],
          ['right', right],
        ] as const) {
          const j = JOINTS.indexOf(`${side}_foot`) * 3
          const off = [0, 1, 2].map((axis) => places[j + axis]! - foot.ankle[axis]!)
          // A foot in the air may cut its way a little short.
          expect(Math.hypot(...off)).toBeLessThan(foot.air > 0 ? 0.03 : 0.003)
        }
      }
    }
  }
}, 30_000)

test('backwards: the toes come down first and the heel leaves last, in steps shorter and slower than ahead', () => {
  for (const figure of people) {
    const back = stepsOf(figure, [0, 0, -3], false)
    const ahead = stepsOf(figure, [0, 0, 3])
    for (const { side, times } of back.steps.slice(1, -1)) {
      expect(back.legs.foot(side, times[1]).pitch).toBeLessThan(-6)
      expect(back.legs.foot(side, times[2]).pitch).toBeGreaterThan(20)
      // The heel is lowered, not dropped.
      expect(times[3] - times[2]).toBeGreaterThan(0.2)
    }
    for (const [k, step] of back.steps.slice(1).entries()) expect(step.side).not.toBe(back.steps[k]!.side)
    const most = (steps: Swing[]) => Math.max(...steps.map((step) => Math.abs(along(step))))
    expect(most(back.steps)).toBeLessThan(0.72 * most(ahead.steps))
    expect(most(back.steps)).toBeGreaterThan(0.45 * most(ahead.steps))
    const speed = (legs: Legs) => Math.max(...Array.from({ length: 60 }, (_, i) => legs.at(i / 10).speed))
    expect(speed(back.legs) / speed(ahead.legs)).toBeGreaterThan(0.5)
    expect(speed(back.legs) / speed(ahead.legs)).toBeLessThan(0.7)
    // The first and the last step are half ones: the feet begin and end side by side.
    expect(Math.abs(along(back.steps[0]!))).toBeLessThan(0.6 * most(back.steps))
    expect(Math.abs(along(back.steps.at(-1)!))).toBeLessThan(0.6 * most(back.steps))
  }
})

test('aside: the foot on that side steps out, the other one to it, some 30 cm at a time', () => {
  for (const figure of people) {
    for (const [far, pairs] of [
      [0.1, 1],
      [0.3, 1],
      [-0.5, 2],
      [1, 4],
      [-3, undefined],
    ] as const) {
      const { steps, ends } = stepsOf(figure, [far, 0, 0], false)
      if (pairs) expect(steps.length).toBe(2 * pairs)
      expect(steps.length % 2).toBe(0)
      for (const [k, step] of steps.entries()) {
        expect(step.side).toBe(far > 0 === (k % 2 === 0) ? 'left' : 'right')
        expect(Math.sign(across(step))).toBe(Math.sign(far))
        expect(Math.abs(across(step))).toBeLessThan(0.36)
        expect(Math.abs(across(step))).toBeCloseTo(Math.abs(far) / (steps.length / 2), 6)
      }
      // While the other foot follows, the hips are nearer to the one that carries, for as long as they go on.
      const actor = still(figure)
      actor.go({ at: 0, to: [far, 0, 0], turn: false })
      for (let k = 0; k < Math.min(2, steps.length / 2); k++) {
        const [out, after] = [steps[2 * k]!, steps[2 * k + 1]!]
        const hips = actor.poseAt(lerp(after.times[1], after.times[2], 0.5)).root[0]
        const share = (hips - after.from.ankle[0]) / (out.to.ankle[0] - after.from.ankle[0])
        expect(share).toBeGreaterThan(0.6)
        expect(share).toBeLessThan(1)
      }
      expect(ends).toBeGreaterThan(1)
    }
  }
})

test('nothing jerks in steps back and aside, nor where a walk, a step back, a step aside and a turn join', () => {
  for (const figure of people) {
    for (const to of PLACES) {
      const actor = still(figure)
      const ends = actor.go({ at: 0, to, turn: false })
      expect(jerk(actor, ends + 0.2)).toBeLessThan(0.35)
    }
    const actor = still(figure)
    for (const to of [
      [0, 0, 1.8],
      [0, 0, 1.4],
      [0.4, 0, 1.4],
      [0.4, 0, 2.5],
      [0.4, 0, 0],
    ] as Place[]) {
      actor.go({ at: 0, to })
    }
    expect(jerk(actor, actor.busyUntil + 0.2)).toBeLessThan(0.35)
  }
}, 30_000)

test('backing down and up a slope: feet stand on the ground there', () => {
  for (const slope of [0.3, -0.3]) {
    const ground = (_x: number, z: number) => slope * z
    const legs = new Legs(rigOf(people[0]!), MANNERS.calm, ground, { x: 0, z: 0, heading: 0 }, 'Anna')
    const ends = legs.go(0, [[0, -2]], { gait: 'walk', turn: false })
    const flat = stepsOf(people[0]!, [0, 0, -2], false)
    expect(ends).toBeGreaterThan(flat.ends)
    const { ankle } = legs.foot('left', ends)
    expect(ankle[1] - ground(ankle[0], ankle[2])).toBeGreaterThan(0.03)
    expect(ankle[1] - ground(ankle[0], ankle[2])).toBeLessThan(0.12)
    const actor = createActor(people[0]!, { idle: false, ground })
    actor.go({ at: 0, to: [0, 0, -2], turn: false })
    expect(jerk(actor, ends + 0.2)).toBeLessThan(0.35)
  }
})

test('seconds are kept back and aside as well, and what can not be kept says what to write', () => {
  for (const figure of people) {
    for (const to of PLACES) {
      const own = still(figure).go({ at: 0, to, turn: false })
      for (const seconds of [own * 0.95, own * 1.3, own * 3]) {
        const actor = still(figure)
        // A place very near takes a second or so at any speed, and three at most.
        const far = Math.hypot(to[0], to[2])
        if ((seconds < own && far < 1) || (seconds > 2 * own && far < 0.2)) continue
        expect(actor.go({ at: 2, to, turn: false, seconds })).toBeCloseTo(2 + seconds, 6)
        const { at } = actor.placeAt(2 + seconds)
        expect(Math.hypot(at[0] - to[0], at[2] - to[2])).toBeLessThan(1e-6)
        expect(
          Math.hypot(at[0] - actor.placeAt(2 + 0.6 * seconds).at[0], at[2] - actor.placeAt(2 + 0.6 * seconds).at[2]),
        ).toBeGreaterThan(0.01)
      }
    }
  }
  const actor = still(people[0]!)
  const go = (o: { to?: Place; seconds?: number; gait?: 'run'; via?: Place[] }) => () =>
    actor.go({ at: 0, to: [0, 0, -2], turn: false, ...o })
  expect(go({ seconds: 1 })).toThrow(
    /Without turning a way of 2.00 m takes at least \d\.\d+ s, not 1: write more seconds/,
  )
  expect(go({ seconds: 900 })).toThrow(/takes at most \d+\.\d+ s, not 900: write fewer seconds/)
  expect(go({ gait: 'run' })).toThrow(/Nobody can run backwards or sideways: leave gait out .* leave turn: false out/)
  expect(go({ via: [[1, 0, 0]] })).toThrow(/leave via out and write one go for each part/)
  expect(actor.busyUntil).toBe(0)
  // The least seconds a message names are enough.
  let least = 0
  try {
    go({ seconds: 1 })()
  } catch (error) {
    least = Number(/at least (\S+) s/.exec(String(error))![1])
  }
  expect(go({ seconds: least })()).toBeCloseTo(least, 6)
})

test('faster than legs go without turning is as fast as they go', () => {
  const at = (speed?: number) => still(people[0]!).go({ at: 0, to: [0, 0, -4], turn: false, ...(speed && { speed }) })
  expect(at(1)).toBeLessThan(at())
  expect(at(9)).toBe(at(4))
  expect(at(0.3)).toBeGreaterThan(at())
})

test('as orders: the answer says that they step and what they face, and a wrong field says what to write', () => {
  const actor = still(people[0]!)
  const said = (go: object) => tell(actor, { go } as Order, actor.busyUntil).text
  expect(said({ to: [0, 0, -0.4] })).toMatch(
    /^Anna goes to \[0, 0, -0.4\], about 0.4 m, and steps back, still facing 0°; there at/,
  )
  expect(said({ to: [0.4, 0, -0.4] })).toContain('steps to their left')
  expect(said({ to: [-1, 0, -1.6], turn: false })).toContain('steps back and to their right')
  // What they face in the end is not what they faced on the way.
  const turning = still(people[0]!)
  const there = tell(turning, { go: { to: [0, 0, -0.4], facing: 90 } })
  expect(there.text).toContain('steps back, still facing 0°, then turns to 90°; there at')
  expect(Math.round(turning.placeAt(there.ends).facing)).toBe(90)
  expect(said({ to: [-1, 0, 2] })).toContain('goes to [-1, 0, 2] at a walk')
  for (const field of ['back', 'side', 'backwards']) {
    expect(() => said({ to: [0, 0, 0], [field]: true })).toThrow(new RegExp(`go has no ${field}.*turn: false`))
  }
  expect(() => said({ to: [0, 0, 0], turn: 90 })).toThrow(/write facing/)
  expect(ordersGuide()).toContain('turn: false')
})

test('a turn goes over into the way after it: the foot that is behind steps out at once, and nobody halts', () => {
  for (const figure of people) {
    for (const [to, gait] of [
      [[0, -3], 'walk'],
      [[3, 0], 'walk'],
      [[-2, -2], 'run'],
    ] as const) {
      const legs = new Legs(rigOf(figure), MANNERS.calm, () => 0, { x: 0, z: 0, heading: 0 }, 'Somebody')
      legs.go(0, [to], { gait })
      const turned = legs.moves[0]!.to
      const steps = SIDES.flatMap((side) => legs.swings[side].map((swing) => ({ side, ...swing })))
      steps.sort((a, b) => a.times[1] - b.times[1])
      const last = steps.findLast((step) => step.times[3] <= turned + 1e-9)!
      const next = steps[steps.indexOf(last) + 1]!
      expect(next.side).not.toBe(last.side)
      expect(next.times[1] - turned).toBeLessThan(0.3)
      // It still points where it pointed in the turn, and comes round with its step along the way.
      expect(Math.abs(next.to.yaw - next.from.yaw)).toBeGreaterThan(20)
      expect(Math.hypot(across(next), along(next))).toBeGreaterThan(0.2)
      for (let t = 0; t < next.times[3]; t += 2 * FRAME) {
        expect(footGap(rigOf(figure), legs.foot('left', t), legs.foot('right', t))).toBeGreaterThan(
          0.9 * footRoom(rigOf(figure)),
        )
      }
    }
  }
}, 30_000)

test('who turns looks there first, unless they look at something', () => {
  const headed = (actor: Actor, t: number) => {
    const places = jointsOf(actor.figure, actor.poseAt(t))
    const place = (name: (typeof JOINTS)[number]) => JOINTS.indexOf(name) * 3
    const [l, r] = [place('left_eye'), place('right_eye')]
    // The line from the right eye to the left one is a quarter turn from where the head faces.
    return (Math.atan2(places[r + 2]! - places[l + 2]!, places[l]! - places[r]!) * 180) / Math.PI
  }
  const free = still(people[0]!)
  free.turn({ at: 0, to: 90 })
  expect(headed(free, 0.4) - free.placeAt(0.4).facing).toBeGreaterThan(12)
  expect(headed(free, 2)).toBeCloseTo(90, 0)
  const held = still(people[0]!)
  held.look([0, held.headAt(0)[1], 50], { at: -5 })
  held.turn({ at: 0, to: 60 })
  expect(headed(held, 0.4)).toBeLessThan(headed(free, 0.4))
})

test('a turn on the spot takes two steps of each foot at most, and they end standing where they always stand', () => {
  for (const figure of people) {
    const rig = rigOf(figure)
    for (const to of [40, 90, 135, 180, -120, -180]) {
      const legs = new Legs(rig, MANNERS.calm, () => 0, { x: 0, z: 0, heading: 0 }, 'Somebody')
      const done = legs.turn(0, to)
      const place = standing(rig, { x: 0, z: 0, heading: to }, () => 0, standWidth(rig))
      for (const side of SIDES) {
        expect(legs.swings[side].length).toBe(Math.abs(to) > 61 ? 2 : 1)
        const [x, , z] = legs.foot(side, done).ankle
        // Only as far off as the other foot was in the way when it came down.
        expect(Math.hypot(x - place[side].ankle[0], z - place[side].ankle[2])).toBeLessThan(
          Math.abs(to) > 61 ? 0.05 : 0.09,
        )
      }
    }
  }
})
