import { type Gait, GAITS, type GaitShape, type MannerShape } from './gaits.js'
import { clamp, forward, leftward } from './math.js'
import type { Rig, Side } from './rig.js'
import {
  climbsOver,
  type Ground,
  marksOver,
  metresAt,
  other,
  type Planned,
  type Print,
  printOn,
  speedFor,
  standWidth,
  steepness,
  type Swing,
  type WayMove,
} from './steps.js'
import { type Pace, paceOver, pathThrough, type Place, whenDone } from './way.js'

/**
 * Metres of a step and metres a second of somebody with legs of 0.8 m who does not turn to where they go. Aside a foot
 * steps out and the other one to it, so the body gets on by half of a foot's way with each.
 */
const ASIDE = { step: 0.15, speed: 0.34 }
const BACK = { step: 0.42, speed: 0.72 }
/** Seconds in which the weight goes over to one foot before the other one leaves; the body gets going meanwhile. */
const SHIFT = 0.42
const WAIT = 0.16
/** Faster than so much of that nobody gets without turning. */
const BRISKEST = 1.6

/** The four times of a step, as in `GaitShape.phases`: backwards they are those of a walk read from the end. */
const TIMES = {
  back: [-1.7, -1.45, -0.6, -0.1],
  aside: [-1.7, -1.25, -0.5, -0.1],
  ahead: GAITS.walk.phases,
} as const

/** Where the body still is when the last foot lands and when it stands, as shares of a step before the end. */
const LAST = { back: [0.07, 0.01], aside: [0.03, 0.002], ahead: [0.07, 0.01] } as const

export interface UnturnedOrder {
  from: number
  /** x and z of where to go, in a straight line. */
  to: readonly [number, number]
  gait: Gait
  shape: GaitShape
  manner: MannerShape
  /** As fast as they can when that is less. */
  speed?: number | undefined
  seconds?: number | undefined
  ground: Ground
}

/**
 * A way back, aside or both, facing all the time where they face now. Backwards the feet pass each other and come down
 * on the toes; to a side the foot on that side steps out first and the other one follows it, so they never cross.
 */
export function planUnturned(
  rig: Rig,
  start: Place,
  prints: Record<Side, Print>,
  order: UnturnedOrder,
): Planned<WayMove> {
  const { shape, manner, ground, from, to: goal } = order
  const path = pathThrough([[start.x, start.z], goal], start.heading)
  path.headings.fill(start.heading)
  const { total } = path
  const [front, left] = [forward(start.heading), leftward(start.heading)]
  const ahead = (goal[0] - start.x) * front[0] + (goal[1] - start.z) * front[2]
  const aside = (goal[0] - start.x) * left[0] + (goal[1] - start.z) * left[2]
  const sidelong = Math.abs(aside) > 0.02
  const steep = steepness(path, ground)
  const long = rig.figure.measures.inseam / 0.8
  const size = Math.sqrt(rig.scale)
  const [shift, wait] = [SHIFT * size, WAIT * size]
  const leaves = from + wait

  const usual = (Math.sqrt(long) * total) / Math.hypot(aside / ASIDE.speed, ahead / BACK.speed)
  const paceAt = (speed: number): Pace => {
    const quick = speed / usual
    const least = size * (0.9 + 0.45 * Math.min(1, total / (0.5 * long)))
    return paceOver(total, speed, size * (0.75 + 0.25 * quick), size * (1 + 0.3 * quick), least)
  }
  const fastest = BRISKEST * usual
  const what = `Without turning a way of ${total.toFixed(2)} m`
  const wanted =
    order.seconds === undefined
      ? Math.min(fastest, order.speed ?? (usual * shape.speed * manner.speed) / (1 + 1.2 * steep))
      : speedFor({ seconds: order.seconds - wait, wait, fastest, what }, paceAt)
  const pace = paceAt(wanted)

  // Slower is shorter steps, too. To a side they come in pairs.
  const share = (long * manner.step * (0.55 + 0.45 * Math.min(1.3, wanted / usual))) / (1 + 0.8 * steep)
  const parts = (metres: number, step: number) => Math.max(1, Math.ceil(Math.abs(metres) / (step * share) - 0.1))
  const pairs = sidelong ? parts(aside, 2 * ASIDE.step) : 0
  const passing = parts(ahead, BACK.step) + 1
  const count = Math.max(2 * pairs, passing + (sidelong ? passing % 2 : 0))
  const cut = marksOver(pace, (1.15 * total) / (count - 1))
  const marks = Array.from({ length: count }, (_, k) => metresAt(cut, (k * (cut.length - 1)) / (count - 1)))
  const step = Math.max(...marks.slice(1).map((metres, k) => metres - marks[k]!))
  const { heights, climbs } = climbsOver(path, marks, ground)
  // Closer to the foot that has stepped out, while the other one follows.
  const early = marks.map((metres, k) =>
    sidelong && k % 2 ? 0.6 * Math.max(0, ((k + 1) / count) * total - metres) * (aside / total) ** 2 : 0,
  )

  const wide = standWidth(rig)
  const printAt = (side: Side, k: number): Print => {
    const back = (ahead * marks[Math.min(k, count - 1)]!) / total
    const out = sidelong ? aside * (Math.ceil(k / 2) / (count / 2)) : (aside * back) / (ahead || 1)
    const x = start.x + front[0] * back + left[0] * out
    const z = start.z + front[2] * back + left[2] * out
    const beside = side === 'left' ? wide : -wide
    return printOn(rig, rig.legs[side], { x, z, heading: start.heading }, beside, ground)
  }

  // The foot on the side they go to, else the one that is farther from the goal, goes first.
  const along = (print: Print) =>
    (print.ankle[0] - start.x) * (goal[0] - start.x) + (print.ankle[2] - start.z) * (goal[1] - start.z)
  const behind = (along(prints.left) - along(prints.right)) / total
  let side: Side = (sidelong ? aside > 0 : behind < -0.02) ? 'left' : 'right'

  const swings: Record<Side, Swing[]> = { left: [], right: [] }
  const now = { ...prints }
  const there = (share: number) => leaves + whenDone(pace, total - share * step)
  const at = (steps: number) => leaves + whenDone(pace, metresAt(marks, steps))
  for (let k = 1; k <= count; k++) {
    const to = printAt(side, k)
    const by = [to.ankle[0] - now[side].ankle[0], to.ankle[2] - now[side].ankle[2]] as const
    const forth = by[0] * front[0] + by[1] * front[2]
    const across = by[0] * left[0] + by[1] * left[2]
    const kind = Math.abs(forth) < Math.max(0.06, 0.6 * Math.abs(across)) ? 'aside' : forth < 0 ? 'back' : 'ahead'
    const t = TIMES[kind].map((phase) => at(k + phase)) as [number, number, number, number]
    // The last foot is down shortly before the body is there.
    if (k === count) [t[2], t[3]] = [there(LAST[kind][0]), there(LAST[kind][1])]
    if (k === 1) [t[0], t[1]] = [from + 0.5 * shift, from + shift]
    t[0] = Math.max(t[0], swings[side].at(-1)?.times[3] ?? 0)
    t[1] = Math.max(t[1], t[0] + 0.05, (swings[other(side)].at(-1)?.times[2] ?? 0) + 0.03)
    t[2] = Math.max(t[2], t[1] + 0.12)
    t[3] = Math.max(t[3], t[2] + 0.04)
    const reach = clamp(Math.abs(forth) / (2 * BACK.step * long), 0.3, 1)
    swings[side].push({
      ...{ times: t, from: now[side], to, lift: 0.05 * rig.scale * manner.lift, push: 2 },
      ...(kind === 'aside' && { off: 16, strike: 0, soft: true }),
      ...(kind === 'back' && { off: 42 * reach, strike: 16 * reach, back: true }),
      ...(kind === 'ahead' && { off: 45 * reach, strike: 12 * reach }),
      ...(k === 1 && { lead: from }),
    } as Swing)
    now[side] = to
    side = other(side)
  }
  const last = Math.max(swings.left.at(-1)?.times[3] ?? 0, swings.right.at(-1)?.times[3] ?? 0)
  const slant = ahead / total
  const move: WayMove = {
    ...{
      kind: 'way',
      from,
      leaves,
      to: Math.max(leaves + pace.seconds, last),
      start,
      end: { ...start, x: goal[0], z: goal[1] },
    },
    ...{ path, pace, marks, step, heights, climbs, early, slant, gaitName: order.gait },
    gait: { ...shape, phases: TIMES.back, lean: slant > 0 ? shape.lean * slant : 1, swing: shape.swing },
  }
  return { move, swings, prints: now }
}
