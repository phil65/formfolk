import type { Vec3 } from '../figure/types.js'
import type { Hold } from './holding.js'
import { RAD, smooth, span } from './math.js'

/**
 * What hangs from a hand is a pendulum on the point the fingers hold. Where it is follows from how that point moved in
 * the seconds before, and from nothing else: no frame knows of another, so any second may be asked for in any order.
 */
const PENDULUM = {
  gravity: 9.81,
  /** Share of the damping at which it would not swing at all: a push is a tenth of itself after two seconds or so. */
  damping: 0.25,
  /** Share of the swing that shows: fingers closed round a handle hold it back, a free one goes 20° in a mere walk. */
  shows: 0.6,
  /** Seconds that count; what is older than `fades` counts less and less. */
  seconds: 3,
  fades: 2,
}
/** Metres from the hand down to where its weight is, for a thing with its zero point at the handle, and at least. */
const LONG = { usual: 0.35, least: 0.15 }
/** Degrees it goes at most: forward and back, away from the body, and towards the leg beside it. */
const MOST = { ahead: 20, out: 12, inward: 4 }
/** The hand is looked at so many times a second, always at the same seconds: frames near each other share the looks. */
const RATE = 30

/** How far below the hand a thing hangs: down to its zero point, on which it stands, if it is held above that. */
export const hangsBy = ([, y]: Vec3): number => (y < 0.05 ? LONG.usual : Math.max(LONG.least, y))

/** The last look that is not after a second. */
function lookAt(t: number): number {
  const look = Math.floor(t * RATE)
  return look / RATE > t ? look - 1 : look
}

/**
 * How far a pendulum is from under the hand at a second, in metres along x and z, by where the hand is `now` and was at
 * the looks before. Its way is taken as straight from one look to the next and from the last one to now, so it pushes only
 * at the looks, and each push swings on by itself until it has died away. It hangs still at `from`, whatever the hand did
 * before.
 */
export function swungBy(
  long: number,
  from: number,
  t: number,
  now: Vec3,
  hand: (look: number) => Vec3,
): [number, number] {
  const free = Math.sqrt(PENDULUM.gravity / long)
  const [dies, beats] = [PENDULUM.damping * free, Math.sqrt(1 - PENDULUM.damping ** 2) * free]
  let [x, z] = [0, 0]
  const first = Math.max(Math.ceil(from * RATE) + 1, Math.ceil((t - PENDULUM.seconds) * RATE))
  const last = lookAt(t)
  // Counted from the first: seconds so large that one more look is the same number would never get to the last.
  for (let i = 0; i <= last - first; i++) {
    const look = first + i
    const ago = t - look / RATE
    // A push of this very moment has moved nothing yet.
    if (ago < 1e-9) break
    const left = 1 - smooth(span(ago, PENDULUM.fades, PENDULUM.seconds))
    const push = ((Math.exp(-dies * ago) * Math.sin(beats * ago)) / beats) * left
    const [before, here] = [hand(look - 1), hand(look)]
    const [after, seconds] = look === last ? [now, ago] : [hand(look + 1), 1 / RATE]
    x -= push * ((after[0] - here[0]) / seconds - (here[0] - before[0]) * RATE)
    z -= push * ((after[2] - here[2]) / seconds - (here[2] - before[2]) * RATE)
  }
  return [x * PENDULUM.shows, z * PENDULUM.shows]
}

const softly = (slope: number, degrees: number): number => {
  const most = Math.tan(degrees * RAD)
  return most * Math.tanh(slope / most)
}

/** Keeps a swing, as slopes ahead and out from the body, within what it may do; small ones stay as they are. */
export const kept = (ahead: number, out: number): [number, number] => [
  softly(ahead, MOST.ahead),
  softly(out, out < 0 ? MOST.inward : MOST.out),
]

/** 1 while a thing swings freely, down to 0 as the hand puts it down: it stands where it is put. */
export const freely = ({ put }: Hold, t: number): number => (put ? 1 - smooth(span(t, put.start, put.down)) : 1)

/** Goes up whenever what was kept of anybody's hands may be wrong: a look at somebody else moves one's own hand. */
let changes = 0
let telling = 0
let asking = 0

/** Gives somebody an order, during which their ways and holds change step by step. */
export function whileTold<T>(order: () => T): T {
  telling++
  try {
    return order()
  } finally {
    telling--
    changes++
  }
}

/**
 * Answers a question about a pose or a thing. An order may ask some itself (`facing` as a function), before and after it
 * changed something: then every question begins with nothing kept, and only what it asks in turn shares its looks.
 */
export function whileAsked<T>(answer: () => T): T {
  if (asking === 0 && telling > 0) changes++
  asking++
  try {
    return answer()
  } finally {
    asking--
  }
}

/** Looks that one answer needs at most, and how many are kept before those farther off than that are dropped. */
const NEEDED = PENDULUM.seconds * RATE + 2
const ENOUGH = 4 * NEEDED

/** Where a hand was at each look, by the hold; apart for poses that leave out what follows something (`poseBy`). */
const KEPT = new WeakMap<Hold, { changes: number; whole: Map<number, Vec3>; alone: Map<number, Vec3> }>()

/** The hand at a look, made once for the seconds near it that ask for it, until somebody is told something. */
export function looksAt(hold: Hold, which: 'whole' | 'alone', at: (t: number) => Vec3): (look: number) => Vec3 {
  let mine = KEPT.get(hold)
  if (mine?.changes !== changes) {
    mine = { changes, whole: new Map(), alone: new Map() }
    KEPT.set(hold, mine)
  }
  const known = mine[which]
  return (look) => {
    const before = known.get(look)
    if (before) return before
    const place = at(look / RATE)
    if (known.size >= ENOUGH) for (const one of known.keys()) if (Math.abs(one - look) > NEEDED) known.delete(one)
    known.set(look, place)
    return place
  }
}
