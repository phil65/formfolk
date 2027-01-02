// How a run, a turn and sitting down move, in numbers: what one sees in a video (formshot's `--clip`) and measures here.
import { expect, test } from 'bun:test'
import { type Actor, checkMotion, createActor, GAITS, type Gait, MANNERS, rigOf, tell } from '../src/act'
import { Legs } from '../src/act/legs'
import { footGap, footRoom, planWay, standing, standWidth } from '../src/act/steps'
import { toldOf } from '../src/act/told'
import { bendOf, pathThrough } from '../src/act/way'
import { buildFigure, type Figure, jointsOf } from '../src/figure'
import { times, turned } from '../src/figure/math'
import type { Quat } from '../src/figure/types'
import { JOINTS } from '../src/model'
import { model } from './body'

type Joint = (typeof JOINTS)[number]
type Place = readonly [number, number, number]

const people = [
  buildFigure({ name: 'Anna', body: { build: 'woman' } }, model),
  buildFigure({ name: 'Bruno', body: { build: 'man', height: 1.9 } }, model),
]
const FRAME = 1 / 120
const RUNS = ['jog', 'run', 'sprint'] as const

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

test('a jog: both feet leave the ground, and the body is low over the foot and high in the flight', () => {
  for (const figure of people) {
    const frames = going(figure, 'jog', 12)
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

test('a jog: the leg that carries gives way to 50 degrees at most and pushes off nearly straight', () => {
  for (const figure of people) {
    const frames = going(figure, 'jog', 12)
    const knees = frames
      .filter((at) => down(figure, at, 'left'))
      .map((at) => bent(at, 'left_leg', 'left_knee', 'left_foot'))
    expect(Math.max(...knees)).toBeLessThan(50)
    expect(Math.max(...knees)).toBeGreaterThan(35)
    expect(Math.min(...knees)).toBeLessThan(35)
  }
})

test('jog, run and sprint: each faster by longer and quicker steps, longer in the air, with knees and heels higher', () => {
  for (const figure of people) {
    // For a leg of 0.8 m, as `docs/design.md` has them: speeds and steps grow with its length, times with the root of it.
    const leg = figure.measures.inseam / 0.8
    const seen40 = RUNS.map((gait) => {
      const frames = going(figure, gait, 40)
      const flying = frames.map((at) => !down(figure, at, 'left') && !down(figure, at, 'right'))
      const begins = flying.flatMap((now, i) => (now && i > 0 && !flying[i - 1] ? [i] : []))
      const [first, last] = [begins[0]!, begins.at(-1)!]
      const steps = begins.length - 1
      const seconds = (last - first) * FRAME
      const far = hipsOf(frames[last]!)[2] - hipsOf(frames[first]!)[2]
      const thighs = frames.map((at) => {
        const [, y, z] = minus(at('left_knee'), at('left_leg'))
        return (Math.atan2(z, -y) * 180) / Math.PI
      })
      return {
        speed: far / seconds / Math.sqrt(leg),
        step: far / steps / leg,
        rate: ((60 * steps) / seconds) * Math.sqrt(leg),
        air: flying.slice(first, last).filter(Boolean).length / (last - first),
        thigh: Math.max(...thighs),
        knee: Math.max(...frames.map((at) => bent(at, 'left_leg', 'left_knee', 'left_foot'))),
      }
    })
    const [jog, run, sprint] = seen40 as [Seen, Seen, Seen]
    const between = (value: number, [low, high]: readonly [number, number]) => {
      expect(value).toBeGreaterThan(low)
      expect(value).toBeLessThan(high)
    }
    between(jog.speed, [2.8, 3.2])
    between(run.speed, [4.5, 5])
    between(sprint.speed, [6.7, 7.3])
    between(jog.rate, [150, 170])
    between(run.rate, [170, 195])
    between(sprint.rate, [195, 220])
    between(sprint.step, [1.9, 2.2])
    between(sprint.thigh, [55, 80])
    between(sprint.knee, [115, 135])
    for (const what of ['speed', 'step', 'rate', 'air', 'thigh', 'knee'] as const) {
      expect(run[what], what).toBeGreaterThan(jog[what])
      expect(sprint[what], what).toBeGreaterThan(run[what])
    }
  }
})
type Seen = Record<'speed' | 'step' | 'rate' | 'air' | 'thigh' | 'knee', number>

test('jog, run and sprint: no leg gets longer than it is, from the start to the stop and in a bend', () => {
  for (const figure of people) {
    const rig = rigOf(figure)
    for (const gait of RUNS) {
      const { manner, ground } = { manner: MANNERS.calm, ground: () => 0 }
      const legs = new Legs(rig, manner, ground, { x: 0, z: 0, heading: 0 }, 'Somebody')
      const through = [[2.4, 9] as const, [9, 14] as const]
      const there = legs.go(0, through, { gait })
      const actor = createActor(figure, { idle: false })
      const to = [9, 0, 14] as const
      expect(actor.go({ at: 0, to, via: [[2.4, 0, 9]], gait })).toBeCloseTo(there, 6)
      for (let t = 0; t < there; t += 2 * FRAME) {
        const at = seen(actor, t)
        for (const side of SIDES) {
          expect(long(minus(at(`${side}_foot`), legs.foot(side, t).ankle))).toBeLessThan(0.03)
        }
      }
    }
  }
})

/** The most metres that a foot is from where its steps have it, and metres a second the hips change from frame to frame. */
function strained(actor: Actor, there: number) {
  const { legs } = toldOf(actor)!
  const roots: Float32Array[] = []
  let [missing, jerk] = [0, 0]
  for (let t = 0; t < there; t += FRAME) {
    const at = seen(actor, t)
    for (const side of SIDES) missing = Math.max(missing, long(minus(at(`${side}_foot`), legs.foot(side, t).ankle)))
    roots.push(Float32Array.from(actor.poseAt(t).root))
    const [a, b, c] = roots.slice(-3)
    if (c) jerk = Math.max(jerk, Math.hypot(...[0, 1, 2].map((axis) => (c[axis]! - 2 * b![axis]! + a![axis]!) / FRAME)))
  }
  return { missing, jerk }
}

test('runners at their limits: small people, the least seconds and downhill overstretch no leg', () => {
  const small = buildFigure({ name: 'Small', body: { build: 'woman', height: 1 } }, model)
  for (const [figure, go, ground] of [
    [small, { to: [0, 0, 20], seconds: 5.18 }, () => 0],
    [people[0]!, { to: [0, 0, 20], seconds: 5.18 }, () => 0],
    [people[0]!, { to: [0, 0, 15] }, (_x: number, z: number) => -0.25 * z],
  ] as const) {
    const actor = createActor(figure, { idle: false, ground })
    expect(strained(actor, actor.go({ at: 0, gait: 'sprint', ...go })).missing).toBeLessThan(0.02)
  }
})

test('a run slower than a brisk walk is walked: one foot after the other, and none jumps', () => {
  for (const gait of RUNS) {
    for (const how of [{ seconds: 25 }, { speed: 0.1 }, { speed: 0.2 }, { speed: 1.4 }]) {
      const actor = createActor(people[0]!, { idle: false })
      const there = actor.go({ at: 0, to: [0, 0, 5], gait, ...how })
      if ('seconds' in how) expect(there).toBeCloseTo(25, 6)
      expect(checkMotion(actor).findings).toEqual([])
      const { swings } = toldOf(actor)!.legs as Legs
      const steps = [...swings.left, ...swings.right].sort((a, b) => a.times[2] - b.times[2])
      for (const [k, step] of steps.slice(1).entries()) expect(step.times[1]).toBeGreaterThan(steps[k]!.times[2])
    }
  }
}, 30_000)

test('round a hairpin the hips of a runner go no less evenly than those of a walker', () => {
  const jerk = (gait: Gait) => {
    const actor = createActor(people[0]!, { idle: false })
    return strained(
      actor,
      actor.go({
        at: 0,
        to: [0.5, 0, 0],
        via: [
          [0, 0, 6],
          [0.5, 0, 6],
        ],
        gait,
      }),
    ).jerk
  }
  const walk = jerk('walk')
  for (const gait of RUNS) expect(jerk(gait)).toBeLessThan(1.4 * walk)
})

test('a bend counts as much near the ends of a way and on a short one', () => {
  // A quarter turn within the first 0.9 m, and one on a way of half a metre.
  expect(
    bendOf(
      pathThrough(
        [
          [0, 0],
          [0, 0.4],
          [10, 0.4],
        ],
        0,
      ),
    ),
  ).toBeGreaterThan(2)
  expect(
    bendOf(
      pathThrough(
        [
          [0, 0],
          [0, 0.25],
          [0.25, 0.25],
        ],
        0,
      ),
    ),
  ).toBeGreaterThan(3)
})

test('the faster gait that an error names keeps the seconds, after a turn too', () => {
  for (const seconds of [5.7, 6.2, 6.45, 6.8, 7]) {
    const go = (gait: Gait) => createActor(people[0]!).go({ at: 0, to: [0, 0, -10], gait, seconds })
    let named: string | undefined
    try {
      go('walk')
    } catch (error) {
      named = /gait: "(\w+)"/.exec(String(error))?.[1]
    }
    expect(go(named as Gait)).toBeCloseTo(seconds, 6)
  }
})

test('a runner leans into a bend, and is slower where it is tight', () => {
  const figure = people[0]!
  const wide = { at: 0, to: [12, 0, 12], via: [[3.5, 0, 8.5]], gait: 'run' } as const
  const actor = createActor(figure, { idle: false })
  const there = actor.go(wide)
  // The way bends to their left, which is +x at first: at 45 degrees the left is [0.7, 0, -0.7].
  let most = 0
  for (let t = 0; t < there; t += 0.05) {
    const at = seen(actor, t)
    const [x, y, z] = minus(at('neck'), hipsOf(at))
    const facing = (actor.placeAt(t).facing * Math.PI) / 180
    most = Math.max(most, Math.atan2(x * Math.cos(facing) - z * Math.sin(facing), y))
  }
  expect((most * 180) / Math.PI).toBeGreaterThan(8)
  expect((most * 180) / Math.PI).toBeLessThan(32)
  const speed = (via: Place) => {
    const one = createActor(figure, { idle: false })
    const half = one.go({ at: 0, to: [12, 0, 12], via: [via], gait: 'sprint' }) / 2
    const [a, b] = [one.placeAt(half).at, one.placeAt(half + 0.02).at]
    return Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.02
  }
  expect(speed([0, 0, 12])).toBeLessThan(0.65 * speed([5, 0, 7]))
})

test('a jog: the arms swing at the sides with bent elbows, as far back as forth, and the trunk leans', () => {
  for (const figure of people) {
    const frames = going(figure, 'jog', 12)
    const upright = leaning(seen(createActor(figure, { idle: false }), 0))
    for (const side of ['left', 'right'] as const) {
      const out = side === 'left' ? 1 : -1
      const hands = frames.map((at) => at(`${side}_hand`)[2] - at('spine_3')[2])
      const elbows = frames.map((at) => at(`${side}_elbow`)[2] - at(`${side}_arm`)[2])
      const bends = frames.map((at) => bent(at, `${side}_arm`, `${side}_elbow`, `${side}_hand`))
      // The chest ends some 12 cm before its joint; the wrists stay within half an arm of that.
      expect(Math.max(...hands)).toBeLessThan(0.55 * figure.measures.arm)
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

test('a jog: the ball of a foot that is down stays where it is, at every speed', () => {
  for (const [figure, gait, speed] of [
    ...people.flatMap((one) => RUNS.map((gait) => [one, gait, undefined] as const)),
    [people[0]!, 'jog', 1.8] as const,
    [people[1]!, 'jog', 4.5] as const,
    [people[1]!, 'sprint', 7] as const,
  ]) {
    const actor = createActor(figure, { idle: false })
    const there = actor.go({ at: 0, to: [1, 0, 9], via: [[0, 0, 4]], gait, speed })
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
    ...(Object.keys(GAITS) as Gait[]).map((gait) => (actor: Actor) => actor.go({ at: 0, to: [0, 0, 5], gait })),
    (actor) => actor.go({ at: 0, to: [0, 0, 1.2], gait: 'run' }),
    (actor) => actor.go({ at: 0, to: [0, 0, 8], gait: 'jog', speed: 4.5 }),
    (actor) => actor.go({ at: 0, to: [0, 0, 16], gait: 'run' }),
    (actor) => actor.go({ at: 0, to: [0, 0, 24], gait: 'sprint' }),
    (actor) => actor.go({ at: 0, to: [9, 0, 9], via: [[2.6, 0, 6.4]], gait: 'sprint' }),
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
    ['sprint', undefined],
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

type Side = 'left' | 'right'
const SIDES = ['left', 'right'] as const
type Ground = (x: number, z: number) => number
const rigs = new Map<Figure, ReturnType<typeof rigOf>>()

/** Metres that the heel, the ball and the tip of a sole are over the ground, and degrees the foot is tipped (heel up). */
function soleOf(actor: Actor, t: number, side: Side, ground: Ground = () => 0) {
  const rig = rigs.get(actor.figure) ?? rigOf(actor.figure)
  rigs.set(actor.figure, rig)
  const pose = actor.poseAt(t)
  const places = jointsOf(actor.figure, pose)
  const leg = rig.legs[side]
  const world = (j: number): Quat => {
    const [x, y, z, w] = pose.turns.slice(j * 4, j * 4 + 4)
    const own: Quat = [x!, y!, z!, w!]
    return rig.parent[j]! < 0 ? own : times(world(rig.parent[j]!), own)
  }
  const over = (joint: number, from: Place) => {
    const d = turned(world(joint), from)
    const [x, y, z] = [0, 1, 2].map((axis) => places[joint * 3 + axis]! + d[axis]!) as [number, number, number]
    return y - ground(x, z)
  }
  const thick = rig.rest[leg.toe]![1]
  const [, up, ahead] = turned(world(leg.foot), [0, 0, 1])
  return {
    heel: over(leg.foot, leg.heelFrom),
    ball: over(leg.toe, [0, -thick, 0]),
    tip: over(leg.toe, [0, -thick, 0.45 * Math.hypot(leg.toeFrom[0], leg.toeFrom[2])]),
    tipped: (-Math.atan2(up, ahead) * 180) / Math.PI,
  }
}
/** Where a foot stands one after the other on a way along +z: the places of its ball, and from when to when. */
function standsOf(actor: Actor, until: number) {
  const stands: { side: Side; z: number; from: number; to: number }[] = []
  for (const side of SIDES) {
    let now: (typeof stands)[number] | undefined
    for (let t = 0; t <= until; t += 2 * FRAME) {
      const flat = Math.max(...Object.values(soleOf(actor, t, side)).slice(0, 3)) < 0.0005
      if (!flat) now = undefined
      else if (now) now.to = t
      else stands.push((now = { side, z: seen(actor, t)(`${side}_toe_base`)[2], from: t, to: t }))
    }
  }
  return stands.sort((a, b) => a.from - b.from)
}

test('a start: the weight goes over to the foot that stays before the other one leaves, and speed comes in steps', () => {
  for (const figure of people) {
    const actor = createActor(figure, { idle: false })
    const there = actor.go({ at: 0, to: [0, 0, 6] })
    const first = SIDES.map((side) => {
      let [heel, toes] = [0, 0]
      while (soleOf(actor, heel, side).heel < 0.001) heel += FRAME
      while (soleOf(actor, toes, side).tip < 0.001) toes += FRAME
      return { side, heel, toes }
    }).sort((a, b) => a.heel - b.heel)[0]!
    const stays: Side = first.side === 'left' ? 'right' : 'left'
    const foot = seen(actor, 0)(`${stays}_foot`)[0]
    const over = (t: number) => hipsOf(seen(actor, t))[0] / foot
    expect(first.heel).toBeGreaterThan(0.15)
    expect(over(first.heel)).toBeGreaterThan(0.3)
    expect(over(first.toes)).toBeGreaterThan(0.6)
    let most = 0
    for (let t = 0; t < 1; t += FRAME) most = Math.max(most, over(t))
    expect(most).toBeLessThan(0.9)
    const speed = (t: number) => (hipsOf(seen(actor, t + FRAME))[2] - hipsOf(seen(actor, t))[2]) / FRAME
    const full = speed(there / 2)
    expect(speed(first.toes) / full).toBeGreaterThan(0.1)
    expect(speed(first.toes) / full).toBeLessThan(0.5)
    const stands = standsOf(actor, there)
    const steps = stands.slice(2).map(({ z }, i) => z - stands[i + 1]!.z)
    expect(steps[0]!).toBeLessThan(0.92 * steps[2]!)
  }
}, 30_000)

test('a stop: the last steps are shorter and slower, and the body comes to rest over the feet', () => {
  for (const figure of people) {
    for (const gait of ['walk', 'jog'] as const) {
      const actor = createActor(figure, { idle: false })
      const there = actor.go({ at: 0, to: [0, 0, 8], gait })
      const speed = (t: number) => (hipsOf(seen(actor, t + FRAME))[2] - hipsOf(seen(actor, t))[2]) / FRAME
      const full = speed(there / 2)
      // In front of the last one: where feet stand flat, the feet side by side at the end left out.
      const stands = standsOf(actor, there + 0.2)
      const places = [...new Set(stands.map(({ z }) => Math.round(z * 1000) / 1000))]
      const steps = places.slice(1).map((z, i) => z - places[i]!)
      const usual = steps[Math.floor(steps.length / 2)]!
      expect(steps.at(-1)!).toBeLessThan(0.75 * usual)
      const landed = stands.at(-2)!.from
      expect(speed(landed) / full).toBeLessThan(0.65)
      expect(speed(landed) / full).toBeGreaterThan(0.15)
      expect(there - landed).toBeGreaterThan(0.4)
      let brakes = 0
      for (let t = there / 2; t < there + 0.1; t += 0.05) brakes = Math.max(brakes, (speed(t) - speed(t + 0.05)) / 0.05)
      expect(brakes).toBeLessThan(gait === 'walk' ? 2 : 3.4)
      expect(speed(there)).toBeLessThan(0.02)
    }
  }
}, 30_000)

test('a walk: heel, sole and toes come down one after the other and leave so, and nothing goes through the floor', () => {
  for (const figure of people) {
    for (const gait of ['stroll', 'walk', 'hurry'] as const) {
      const actor = createActor(figure, { idle: false })
      const there = actor.go({ at: 0, to: [0, 0, 7], gait })
      const at = Array.from({ length: Math.round((there * 0.5) / FRAME) }, (_, i) => there * 0.25 + i * FRAME)
      const sole = (side: Side) => at.map((t) => soleOf(actor, t, side))
      const both = { left: sole('left'), right: sole('right') }
      const touching = 0.0008
      const edges = (list: readonly number[], lands: boolean) =>
        list.flatMap((now, i) => (i > 0 && now < touching === lands && list[i - 1]! < touching !== lands ? [i] : []))
      for (const side of SIDES) {
        const [heel, ball, tip] = (['heel', 'ball', 'tip'] as const).map((part) => both[side].map((one) => one[part]))
        expect(Math.min(...heel!, ...ball!, ...tip!)).toBeGreaterThan(-0.001)
        const lands = edges(heel!, true)
        expect(lands.length).toBeGreaterThan(1)
        for (const i of lands.slice(0, -1)) {
          const next = (list: number[], down: boolean, after: number) => edges(list, down).find((k) => k >= after)!
          const flat = next(ball!, true, i)
          const rises = next(heel!, false, flat)
          const leaves = next(ball!, false, rises)
          const last = next(tip!, false, rises)
          expect(flat - i).toBeGreaterThan(3)
          expect(rises).toBeGreaterThan(flat)
          expect(leaves).toBeGreaterThan(rises)
          expect(last).toBeGreaterThanOrEqual(leaves)
          // The heel is up a little when the other foot lands, and far when the toes leave.
          const other = edges(
            both[side === 'left' ? 'right' : 'left'].map((one) => one.heel),
            true,
          ).find((k) => k > i)!
          expect(both[side][i]!.tipped).toBeLessThan(-8)
          expect(both[side][other]!.tipped).toBeGreaterThan(8)
          expect(both[side][other]!.tipped).toBeLessThan(35)
          expect(both[side][leaves]!.tipped).toBeGreaterThan(40)
          // The ankle gets faster all the way from the rising heel into the swing: it does not stop at the toes.
          const ankle = (k: number) => seen(actor, at[k]!)(`${side}_foot`)[2]
          const speeds = [-9, -6, -3, 0, 3, 6].map((k) => ankle(leaves + k + 3) - ankle(leaves + k))
          for (let k = 1; k < speeds.length; k++) expect(speeds[k]!).toBeGreaterThan(0.95 * speeds[k - 1]!)
          // Halfway to the next landing the toes are off the floor by one to a few centimetres.
          const under = lands.find((k) => k > i)!
          const halfway = Math.round(lerped(leaves, under, 0.5))
          expect(tip![halfway]!).toBeGreaterThan(0.01)
          expect(tip![halfway]!).toBeLessThan(0.1)
        }
      }
    }
  }
}, 30_000)
const lerped = (a: number, b: number, share: number) => a + (b - a) * share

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

test('on a slope soles lie on the ground, in standing and in every step, and the hips climb evenly', () => {
  const slopes: Ground[] = [(_x, z) => 0.4 * z, (_x, z) => -0.4 * z, (x) => 0.3 * x, (x, z) => 0.15 * z - 0.2 * x]
  for (const figure of people) {
    for (const ground of slopes) {
      const actor = createActor(figure, { idle: false, ground })
      for (const side of SIDES) {
        const { heel, ball, tip } = soleOf(actor, 0, side, ground)
        for (const part of [heel, ball, tip]) expect(Math.abs(part)).toBeLessThan(0.002)
      }
      const there = actor.go({ at: 0, to: [0, 0, 3] })
      let stood = 0
      for (let t = 0; t < there + 0.2; t += 4 * FRAME) {
        for (const side of SIDES) {
          const { heel, ball, tip } = soleOf(actor, t, side, ground)
          expect(Math.min(heel, ball, tip)).toBeGreaterThan(-0.003)
          if (Math.max(heel, ball, tip) < 0.002) stood++
        }
        const climb = (hipsOf(seen(actor, t + 2 * FRAME))[1] - hipsOf(seen(actor, t))[1]) / (2 * FRAME)
        expect(Math.abs(climb)).toBeLessThan(1)
      }
      expect(stood).toBeGreaterThan(50)
    }
  }
}, 30_000)

test('on stairs a foot stands level, also over an edge, and the body goes up without jumping', () => {
  const stairs: Ground = (_x, z) => 0.17 * Math.floor(z / 0.3)
  for (const z of [0.05, 0.15, 0.28, 0.33]) {
    const actor = createActor(people[0]!, { idle: false, at: [0, 0, z], ground: stairs })
    expect(Math.abs(soleOf(actor, 0, 'left').tipped)).toBeLessThan(0.1)
  }
  const climber = createActor(people[0]!, { idle: false, ground: stairs })
  const there = climber.go({ at: 0, to: [0, 0, 3] })
  for (let t = 0; t < there + 0.2; t += 2 * FRAME) {
    const [now, next] = [climber.poseAt(t).root[1], climber.poseAt(t + 2 * FRAME).root[1]]
    expect(Math.abs(next - now) / (2 * FRAME)).toBeLessThan(3)
  }
}, 30_000)

test('a jog: the heel of the leg that swings through stays below the knee, bent to about a right angle', () => {
  for (const figure of people) {
    const frames = going(figure, 'jog', 12)
    const bends = frames.map((at) => bent(at, 'left_leg', 'left_knee', 'left_foot'))
    expect(Math.max(...bends)).toBeGreaterThan(75)
    expect(Math.max(...bends)).toBeLessThan(102)
    for (const at of frames) expect(at('left_foot')[1]).toBeLessThan(0.8 * at('left_knee')[1])
  }
}, 30_000)

test('whatever the way is, a walker has a foot on the floor at any time, and no foot jumps', () => {
  const figure = people[0]!
  for (const [metres, speed] of [
    [0.05, undefined],
    [0.2, undefined],
    [0.5, 3],
    [0.9, undefined],
    [1.4, 0.3],
    [2.5, undefined],
    [4, 2.5],
    [3, 0.05],
  ] as const) {
    const actor = createActor(figure, { idle: false })
    const there = actor.go({ at: 0, to: [0, 0, metres], speed })
    const every = Math.max(2 * FRAME, there / 400)
    let before = seen(actor, 0)
    for (let t = every; t < there + 0.2; t += every) {
      const parts = SIDES.map((side) => soleOf(actor, t, side))
      expect(Math.min(...parts.flatMap(({ heel, ball, tip }) => [heel, ball, tip]))).toBeLessThan(0.0005)
      const at = seen(actor, t)
      for (const side of SIDES) {
        const moved = long(minus(at(`${side}_foot`), before(`${side}_foot`)))
        expect(moved / every).toBeLessThan(speed && speed > 2 ? 9 : 5)
      }
      before = at
    }
    expect(at2(seen(actor, there), 'left_foot')).toBeCloseTo(metres + rest(figure, 'left_foot')[2], 2)
  }
}, 30_000)

test('no foot of a walker leaves before the other one is down, however short or slow the way is', () => {
  const rig = rigOf(people[0]!)
  const start = { x: 0, z: 0, heading: 0 }
  const ground = () => 0
  for (const gait of ['stroll', 'walk', 'hurry'] as const) {
    for (const metres of [0.021, 0.06, 0.15, 0.6, 2.3]) {
      for (const speed of [0.05, 0.1, 0.4, 1, 4]) {
        const { swings } = planWay(rig, start, standing(rig, start, ground, standWidth(rig)), {
          ...{ from: 0, through: [[0, metres]], gait, shape: GAITS[gait], manner: MANNERS.calm, speed, ground },
        })
        const inOrder = [...swings.left, ...swings.right].sort((a, b) => a.times[1] - b.times[1])
        for (const [k, swing] of inOrder.slice(1).entries()) {
          expect(swing.times[1]).toBeGreaterThan(inOrder[k]!.times[2])
        }
      }
    }
  }
})
const at2 = (at: (name: Joint) => Place, name: Joint) => at(name)[2]

test('who turns round to go back steps out with the foot that turned first, and does not stop to think', () => {
  for (const figure of people) {
    const actor = createActor(figure, { idle: false })
    const there = actor.go({ at: 0, to: [0, 0, -3] })
    let turned180 = 0
    while (Math.abs(actor.placeAt(turned180).facing) < 179.9) turned180 += FRAME
    const heels = (t: number) => SIDES.filter((side) => soleOf(actor, t, side).heel > 0.002)
    let first = turned180
    while (!heels(first).length) first += FRAME
    expect(first - turned180).toBeLessThan(0.3)
    let landed = turned180
    while (!heels(landed).length) landed -= FRAME
    expect(heels(first)).not.toEqual(heels(landed))
    expect(there).toBeLessThan(6.5)
  }
}, 30_000)

test('a way that is given its seconds takes just them, the turn towards it included, whatever the gait', () => {
  for (const figure of people) {
    for (const gait of Object.keys(GAITS) as Gait[]) {
      for (const far of [0.3, 1, 4, 12]) {
        const own = createActor(figure, { idle: false }).go({ at: 0, to: [0, 0, far], gait })
        for (const seconds of [own * 1.1, own * 1.5, own * 3]) {
          const actor = createActor(figure, { idle: false })
          expect(actor.go({ at: 2, to: [0, 0, far], gait, seconds })).toBeCloseTo(2 + seconds, 6)
          const { at } = actor.placeAt(2 + seconds)
          expect(Math.hypot(at[0], at[2] - far)).toBeLessThan(1e-6)
          // Slower is smaller steps as well: they are still on their way shortly before.
          expect(actor.placeAt(2 + 0.6 * seconds).at[2]).toBeLessThan(far - 0.02)
        }
      }
    }
    // Quicker than the gait's own goes as well, as far as the gait can.
    const quick = createActor(figure, { idle: false })
    const usual = createActor(figure, { idle: false }).go({ at: 0, to: [0, 0, 6] })
    expect(quick.go({ at: 0, to: [0, 0, 6], seconds: 0.85 * usual })).toBeCloseTo(0.85 * usual, 6)
    // Behind them: they turn round first, and that is part of the seconds. What they face there comes after.
    const actor = createActor(figure, { idle: false })
    const turn = createActor(figure, { idle: false }).turn({ at: 0, to: 180 })
    const there = actor.go({ at: 1, to: [0, 0, -3], seconds: 7, facing: 90 })
    expect(actor.placeAt(1 + 7).at[2]).toBeCloseTo(-3, 6)
    expect(there).toBeGreaterThan(8.5)
    expect(actor.placeAt(1 + turn).at[2]).toBeCloseTo(0, 6)
    expect(((actor.placeAt(there).facing % 360) + 360) % 360).toBeCloseTo(90, 6)
  }
  // Who is there already stands for the seconds: what comes after them keeps its time.
  const here = createActor(people[0]!, { idle: false })
  expect(here.go({ at: 1, to: [0, 0, 0.01], seconds: 2 })).toBe(3)
  expect(here.go({ at: 3, to: [0, 0, 0.01] })).toBe(3)
  const told = tell(createActor(people[0]!, { idle: false }), { go: { to: [0, 0, 4], seconds: 6, at: 1 } })
  expect(told.ends).toBeCloseTo(7, 6)
})

test('seconds no gait can keep are an error that names the nearest ones, and nobody has moved', () => {
  const actor = createActor(people[0]!, { idle: false })
  const go = (o: { to: Place; seconds: number; speed?: number; gait?: Gait }) => () => actor.go({ at: 0, ...o })
  expect(go({ to: [0, 0, 4], seconds: 3.5 })).toThrow(/at a walk takes at least 3\.\d+ s, not 3.5: .*gait: "jog"/)
  expect(go({ to: [0, 0, 20], seconds: 7 })).toThrow(/at a walk takes at least \d+\.\d+ s, not 7: .*gait: "run"/)
  // No gait is as quick as that, so none is named.
  expect(go({ to: [0, 0, 4], seconds: 1 })).toThrow(/not 1: write more seconds, or leave/)
  expect(go({ to: [0, 0, 30], seconds: 2, gait: 'run' })).toThrow(
    /at least \d+\.\d+ s, not 2: write more seconds, or leave/,
  )
  // On half a step a run is no quicker, so nobody is sent running.
  expect(go({ to: [0, 0, 0.3], seconds: 0.5 })).toThrow(/not 0.5: write more seconds, or leave/)
  expect(go({ to: [0, 0, 4], seconds: 900 })).toThrow(/takes at most \d+\.\d+ s, not 900: write fewer seconds/)
  // The turn they would begin with is not kept either, and the message counts it.
  expect(go({ to: [0, 0, -3], seconds: 2.5 })).toThrow(
    /at least \d\.\d+ s \(2 s of them the turn towards it\), not 2.5/,
  )
  expect(go({ to: [0, 0, 4], seconds: 5, speed: 1 })).toThrow(/not both/)
  for (const seconds of [0, -1, Number.NaN, Infinity]) {
    expect(go({ to: [0, 0, 4], seconds })).toThrow(/A way can not take/)
  }
  expect(actor.busyUntil).toBe(0)
  expect(actor.placeAt(9)).toMatchObject({ at: [0, 0, 0], facing: 0 })
  // The least seconds the message names are enough.
  expect(actor.go({ at: 0, to: [0, 0, 4], seconds: 3.79 })).toBeCloseTo(3.79, 6)
})
