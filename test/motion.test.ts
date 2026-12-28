// How a run, a turn and sitting down move, in numbers: what one sees in a video (formshot's `--clip`) and measures here.
import { expect, test } from 'bun:test'
import { type Actor, createActor, type Gait, rigOf } from '../src/act'
import { footGap, footRoom } from '../src/act/steps'
import { buildFigure, type Figure, jointsOf } from '../src/figure'
import { JOINTS } from '../src/model'
import { model } from './body'

type Joint = (typeof JOINTS)[number]
type Place = readonly [number, number, number]

const people = [
  buildFigure({ name: 'Anna', body: { build: 'woman' } }, model),
  buildFigure({ name: 'Bruno', body: { build: 'man', height: 1.9 } }, model),
]
const FRAME = 1 / 120

/** Where the joints of somebody are at a second. */
function seen(actor: Actor, t: number): (name: Joint) => Place {
  const places = jointsOf(actor.figure, actor.poseAt(t))
  return (name) => {
    const j = JOINTS.indexOf(name) * 3
    return [places[j]!, places[j + 1]!, places[j + 2]!]
  }
}
const minus = (a: Place, b: Place): Place => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const long = (v: Place) => Math.hypot(...v)
/** Degrees a limb is bent at its middle joint: 0 is straight. */
function bent(at: (name: Joint) => Place, first: Joint, middle: Joint, last: Joint): number {
  const [a, b] = [minus(at(middle), at(first)), minus(at(last), at(middle))]
  return (Math.acos((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / long(a) / long(b)) * 180) / Math.PI
}
const hipsOf = (at: (name: Joint) => Place): Place => {
  const [l, r] = [at('left_leg'), at('right_leg')]
  return [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2]
}
/** Degrees the trunk leans forward (towards +z). */
const leaning = (at: (name: Joint) => Place): number => {
  const [, y, z] = minus(at('neck'), hipsOf(at))
  return (Math.atan2(z, y) * 180) / Math.PI
}
const rest = (figure: Figure, name: Joint) => figure.skeleton.joints[JOINTS.indexOf(name)]!.rest
/** Whether the ball of a foot is on the floor. */
const down = (figure: Figure, at: (name: Joint) => Place, side: 'left' | 'right') =>
  at(`${side}_toe_base`)[1] - rest(figure, `${side}_toe_base`)[1] < 0.004

/** The seconds of a way in the middle of it, at full speed. */
function going(figure: Figure, gait: Gait, metres: number) {
  const actor = createActor(figure, { idle: false })
  const there = actor.go({ at: 0, to: [0, 0, metres], gait })
  const from = there * 0.35
  const count = Math.round((there * 0.3) / FRAME)
  return Array.from({ length: count }, (_, i) => seen(actor, from + i * FRAME))
}

test('a run: both feet leave the ground, and the body is low over the foot and high in the flight', () => {
  for (const figure of people) {
    const frames = going(figure, 'run', 12)
    const flying = frames.map((at) => !down(figure, at, 'left') && !down(figure, at, 'right'))
    const share = flying.filter(Boolean).length / frames.length
    expect(share).toBeGreaterThan(0.25)
    expect(share).toBeLessThan(0.5)
    // Steps a minute, by the time from one flight to the next.
    const begins = flying.flatMap((now, i) => (now && i > 0 && !flying[i - 1] ? [i] : []))
    const cadence = (60 * (begins.length - 1)) / ((begins.at(-1)! - begins[0]!) * FRAME)
    expect(cadence).toBeGreaterThan(150)
    expect(cadence).toBeLessThan(190)
    const heights = frames.map((at) => hipsOf(at)[1])
    expect(flying[heights.indexOf(Math.max(...heights))]).toBe(true)
    expect(flying[heights.indexOf(Math.min(...heights))]).toBe(false)
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.04)
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.1)
  }
})

test('a run: the leg that carries gives way to 50 degrees at most and pushes off nearly straight', () => {
  for (const figure of people) {
    const frames = going(figure, 'run', 12)
    const knees = frames
      .filter((at) => down(figure, at, 'left'))
      .map((at) => bent(at, 'left_leg', 'left_knee', 'left_foot'))
    expect(Math.max(...knees)).toBeLessThan(50)
    expect(Math.max(...knees)).toBeGreaterThan(35)
    expect(Math.min(...knees)).toBeLessThan(35)
  }
})

test('a run: the arms swing at the sides with bent elbows, as far back as forth, and the trunk leans', () => {
  for (const figure of people) {
    const frames = going(figure, 'run', 12)
    const upright = leaning(seen(createActor(figure, { idle: false }), 0))
    for (const side of ['left', 'right'] as const) {
      const out = side === 'left' ? 1 : -1
      const hands = frames.map((at) => at(`${side}_hand`)[2] - at('spine_3')[2])
      const elbows = frames.map((at) => at(`${side}_elbow`)[2] - at(`${side}_arm`)[2])
      const bends = frames.map((at) => bent(at, `${side}_arm`, `${side}_elbow`, `${side}_hand`))
      // The chest ends some 12 cm before its joint; the wrists stay within half an arm of that.
      expect(Math.max(...hands)).toBeLessThan(0.52 * figure.measures.arm)
      expect(Math.min(...hands)).toBeLessThan(-0.06)
      expect(Math.max(...elbows)).toBeLessThan(0.08)
      expect(Math.min(...elbows)).toBeLessThan(-0.15)
      expect(Math.min(...bends)).toBeGreaterThan(80)
      expect(Math.max(...bends)).toBeLessThan(112)
      // A hand that is behind passes beside the hip, not through it.
      for (const [i, at] of frames.entries()) {
        const aside = out * (at(`${side}_hand`)[0] - at('spine_3')[0])
        if (hands[i]! < -0.05) expect(aside).toBeGreaterThan(0.2)
      }
      // No hand goes over to the other side.
      expect(Math.min(...frames.map((at) => out * (at(`${side}_hand`)[0] - at('spine_3')[0])))).toBeGreaterThan(0.05)
    }
    for (const at of frames) {
      expect(leaning(at) - upright).toBeGreaterThan(6)
      expect(leaning(at) - upright).toBeLessThan(15)
    }
  }
})

test('a run: the ball of a foot that is down stays where it is, at every speed', () => {
  for (const [figure, speed] of [
    ...people.map((one) => [one, undefined] as const),
    [people[0]!, 1.8] as const,
    [people[1]!, 4.5] as const,
  ]) {
    const actor = createActor(figure, { idle: false })
    const there = actor.go({ at: 0, to: [1, 0, 6], via: [[0, 0, 3]], gait: 'run', speed })
    for (const side of ['left', 'right'] as const) {
      const floor = rest(figure, `${side}_toe_base`)[1]
      let stood: Place | undefined
      let moved = 0
      let stands = 0
      for (let t = 0; t < there + 0.3; t += 2 * FRAME) {
        const ball = seen(actor, t)(`${side}_toe_base`)
        if (Math.abs(ball[1] - floor) > 0.0005) stood = undefined
        else {
          if (!stood) stands++
          stood ??= ball
          moved = Math.max(moved, long(minus(ball, stood)))
        }
      }
      expect(stands).toBeGreaterThan(2)
      expect(moved).toBeLessThan(0.004)
    }
  }
})

test('nothing jerks: the hips change their speed evenly, whatever the legs do', () => {
  const ways: ((actor: Actor) => number)[] = [
    ...(['stroll', 'walk', 'hurry', 'run'] as const).map(
      (gait) => (actor: Actor) => actor.go({ at: 0, to: [0, 0, 5], gait }),
    ),
    (actor) => actor.go({ at: 0, to: [0, 0, 1.2], gait: 'run' }),
    (actor) => actor.go({ at: 0, to: [0, 0, 8], gait: 'run', speed: 4.5 }),
    (actor) => actor.turn({ at: 0, to: 180 }),
  ]
  for (const [i, tell] of ways.entries()) {
    const actor = createActor(people[i % 2]!, { idle: false })
    const until = tell(actor) + 0.2
    const roots = Array.from({ length: Math.ceil(until / FRAME) }, (_, k) => actor.poseAt(k * FRAME).root)
    let most = 0
    for (let k = 2; k < roots.length; k++) {
      const [a, b, c] = [roots[k - 2]!, roots[k - 1]!, roots[k]!]
      most = Math.max(most, Math.hypot(...[0, 1, 2].map((axis) => (c[axis]! - 2 * b[axis]! + a[axis]!) / FRAME)))
    }
    // Metres a second from one frame to the next: 0.35 is four times what a fall adds.
    expect(most).toBeLessThan(0.35)
  }
}, 20_000)

test('a turn on the spot: feet and legs keep a shoe apart, and one foot stands while the other steps', () => {
  const thin = buildFigure({ name: 'Thin', body: { build: 'woman', hip: 0.5 } }, model)
  for (const figure of [...people, thin]) {
    const rig = rigOf(figure)
    const knees = long(minus(rest(figure, 'left_knee'), rest(figure, 'right_knee')))
    for (const to of [30, 60, 90, 135, 180, -120]) {
      const actor = createActor(figure, { idle: false })
      const done = actor.turn({ at: 0, to })
      let before = seen(actor, 0)
      for (let t = 0; t <= done + 0.1; t += 2 * FRAME) {
        const at = seen(actor, t)
        const print = (side: 'left' | 'right') => {
          const [x, , z] = minus(at(`${side}_toe_base`), at(`${side}_foot`))
          const [rx, , rz] = minus(rest(figure, `${side}_toe_base`), rest(figure, `${side}_foot`))
          return { ankle: at(`${side}_foot`), yaw: ((Math.atan2(x, z) - Math.atan2(rx, rz)) * 180) / Math.PI }
        }
        expect(footGap(rig, print('left'), print('right'))).toBeGreaterThan(0.9 * footRoom(rig))
        expect(long(minus(at('left_knee'), at('right_knee')))).toBeGreaterThan(0.6 * knees)
        const steady = (['left', 'right'] as const).filter(
          (side) => long(minus(at(`${side}_toe_base`), before(`${side}_toe_base`))) < 0.0005,
        )
        expect(steady.length).toBeGreaterThan(0)
        before = at
      }
    }
  }
})

test('sitting down and getting up: hands over the thighs, not in them, and the back bows before the hips lift', () => {
  for (const figure of people) {
    const actor = createActor(figure, { idle: false })
    const seated = actor.sit({ at: 0, until: 2 })
    const until = actor.busyUntil
    const thigh = figure.measures.thigh / (2 * Math.PI)
    for (let t = 0; t <= until; t += FRAME) {
      const at = seen(actor, t)
      for (const side of ['left', 'right'] as const) {
        const [hip, knee, hand] = [at(`${side}_leg`), at(`${side}_knee`), at(`${side}_hand`)]
        const bone = minus(knee, hip)
        const to = minus(hand, hip)
        const along = (to[0] * bone[0] + to[1] * bone[1] + to[2] * bone[2]) / long(bone) ** 2
        const off = long(minus(to, [bone[0] * along, bone[1] * along, bone[2] * along]))
        expect(off).toBeGreaterThan(0.75 * thigh)
      }
    }
    const low = hipsOf(seen(actor, seated + 0.3))[1]
    let up = 2
    while (hipsOf(seen(actor, up))[1] < low + 0.02) up += FRAME
    expect(leaning(seen(actor, up)) - leaning(seen(actor, 2))).toBeGreaterThan(25)
    // The elbows bend and stretch without a snap: degrees from one frame to the next.
    const elbows = Array.from({ length: Math.ceil(until / FRAME) }, (_, i) =>
      bent(seen(actor, i * FRAME), 'left_arm', 'left_elbow', 'left_hand'),
    )
    for (let i = 1; i < elbows.length; i++) expect(Math.abs(elbows[i]! - elbows[i - 1]!)).toBeLessThan(6)
  }
})

test('a walk: the heel lands first on a leg that is nearly straight, and the arms swing to both sides of the body', () => {
  for (const figure of people) {
    const frames = going(figure, 'walk', 8)
    const landings = frames.filter(
      (at, i) =>
        i > 0 &&
        at('left_foot')[2] > hipsOf(at)[2] &&
        down(figure, at, 'left') &&
        !down(figure, frames[i - 1]!, 'left'),
    )
    expect(landings.length).toBeGreaterThan(0)
    for (const at of landings) expect(bent(at, 'left_leg', 'left_knee', 'left_foot')).toBeLessThan(35)
    const hands = frames.map((at) => at('left_hand')[2] - at('left_arm')[2])
    expect(Math.max(...hands)).toBeGreaterThan(0.12)
    expect(Math.min(...hands)).toBeLessThan(-0.08)
  }
})

test('whatever the speed, legs reach the floor where they stand, and a walker does not sink into a lunge', () => {
  const figure = people[0]!
  for (const [gait, speed] of [
    ['walk', 3.5],
    ['hurry', 3],
    ['run', 1],
    ['run', 10],
  ] as const) {
    const actor = createActor(figure, { idle: false })
    const there = actor.go({ at: 0, to: [0, 0, 9], gait, speed })
    const stands = hipsOf(seen(actor, there + 1))[1]
    for (let t = 0; t < there; t += 2 * FRAME) {
      const at = seen(actor, t)
      expect(hipsOf(at)[1]).toBeGreaterThan(0.8 * stands)
      const lowest = Math.min(
        ...(['left', 'right'] as const).map((side) => at(`${side}_toe_base`)[1] - rest(figure, `${side}_toe_base`)[1]),
      )
      expect(lowest).toBeGreaterThan(-0.002)
    }
  }
})

test('a turn on the spot: a foot is off the floor before it goes round, and does not slide', () => {
  for (const figure of people) {
    const actor = createActor(figure, { idle: false })
    const done = actor.turn({ at: 0, to: 180 })
    const slid = { left: 0, right: 0 }
    let before = seen(actor, 0)
    for (let t = FRAME; t <= done; t += FRAME) {
      const at = seen(actor, t)
      for (const side of ['left', 'right'] as const) {
        const [x, , z] = minus(at(`${side}_toe_base`), before(`${side}_toe_base`))
        if (down(figure, at, side) && down(figure, before, side)) slid[side] += Math.hypot(x, z)
      }
      before = at
    }
    // Metres in the three steps each foot takes.
    expect(Math.max(slid.left, slid.right)).toBeLessThan(0.01)
  }
})

test('a speed or a time that can not be is an error that says what to write, and changes nothing', () => {
  const actor = createActor(people[0]!, { idle: false })
  for (const speed of [0, -1, Number.MIN_VALUE, Number.NaN, Infinity]) {
    expect(() => actor.go({ at: 0, to: [0, 0, -3], speed })).toThrow(/at least 0.05/)
  }
  for (const seconds of [0, -1, Number.MIN_VALUE, Number.NaN]) {
    expect(() => actor.turn({ at: 0, to: 90, seconds })).toThrow(/leave seconds out/)
    expect(() => actor.turn({ at: 0, to: [0, 0, 0], seconds })).toThrow(/leave seconds out/)
  }
  expect(actor.busyUntil).toBe(0)
  expect(actor.placeAt(9).facing).toBe(0)
})

test('sitting down and getting up: the trunk never turns faster than people do', () => {
  for (const figure of people) {
    for (const until of [0, 3]) {
      const actor = createActor(figure, { idle: false })
      const seated = actor.sit({ at: 0, until })
      let most = 0
      for (let t = 0; t < actor.busyUntil + 0.2; t += 2 * FRAME) {
        const [now, next] = [leaning(seen(actor, t)), leaning(seen(actor, t + 2 * FRAME))]
        most = Math.max(most, Math.abs(next - now) / (2 * FRAME))
      }
      expect(most).toBeGreaterThan(40)
      expect(most).toBeLessThan(100)
      // The hips are down while the trunk still comes up.
      const down = hipsOf(seen(actor, seated))[1]
      const contact = seated - 0.45
      expect(hipsOf(seen(actor, contact))[1] - down).toBeLessThan(0.01)
      expect(leaning(seen(actor, contact)) - leaning(seen(actor, seated))).toBeGreaterThan(15)
    }
  }
}, 30_000)
