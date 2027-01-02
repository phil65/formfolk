import { type PoseName, POSES } from '../figure/pose.js'
import type { Vec3 } from '../figure/types.js'
import { type ShapeName, SHAPES } from '../model/names.js'
import type { Actor } from './actor.js'
import { type Feeling, FEELING_NAMES } from './feelings.js'
import { type Gait, GAITS } from './gaits.js'
import { type Gesture, type GestureName, GESTURE_NAMES } from './gestures.js'
import type { Carry } from './grasp.js'
import { HAND_SHAPE_NAMES } from './hands.js'
import { EASES, headingOf, near } from './math.js'
import type { Side } from './rig.js'
import { putOrder, takeOrder } from './things-told.js'
import type { Seat } from './types.js'

interface When {
  /** The second it begins; without, now. */
  at?: number
  until?: number
}

/**
 * An order as data, one name with its fields: what an agent writes, a file holds or a button sends. Where only one
 * field matters it may stand alone: `{ feel: 'happy' }`, `{ say: 'Hello' }`, `{ pose: 'squat' }`.
 */
export type Order =
  | {
      go: {
        to: Vec3
        via?: Vec3[]
        gap?: number
        gait?: Gait
        speed?: number
        seconds?: number
        turn?: boolean
        facing?: number | Vec3
        at?: number
      }
    }
  | { turn: number | Vec3 | { to: number | Vec3; seconds?: number; at?: number } }
  | { look: Vec3 | null | (When & { to?: Vec3 | null; facing?: number; up?: number }) }
  | { sit: null | (When & { height?: number; on?: Seat }) }
  | { stand: null | { at?: number } }
  | { feel: Feeling | 'calm' | (When & { name: Feeling | 'calm'; value?: number; rise?: number; fall?: number }) }
  | { face: When & { shape: ShapeName; amount?: number } }
  | { gesture: GestureName | (When & { name: GestureName; hand?: Side }) | (When & Gesture & { hand?: Side }) }
  | { point: Vec3 | (When & { to: Vec3; hand?: Side }) }
  | { reach: Vec3 | (When & { to: Vec3; hand?: Side }) }
  | {
      take:
        | string
        | {
            thing: string
            from?: Vec3
            facing?: number
            by?: Vec3
            carry?: Carry
            thick?: number
            hand?: Side
            at?: number
          }
    }
  | { put: { thing: string; to: Vec3; at?: number } }
  | { pose: PoseName | 'none' | (When & { name: PoseName | 'none'; blend?: number }) }
  | { say: string | { text: string; speed?: number; at?: number } }

export const ORDER_NAMES = [
  ...['go', 'turn', 'look', 'sit', 'stand', 'feel', 'face', 'gesture', 'point', 'reach', 'take', 'put', 'pose', 'say'],
] as const

/** What an order will do, in words, and the second it is over (the second it began, if it stays). */
export interface Answer {
  text: string
  ends: number
}

const s = (n: number) => `${Math.round(n * 10) / 10} s`
const m = (n: number) => `${Math.round(n * 100) / 100} m`
const place = (p: Vec3) => `[${p.map((n) => Math.round(n * 100) / 100).join(', ')}]`
const degrees = (n: number) => `${Math.round(-near(0, -n))}°`
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isPlace = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(finite)
const fields = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

function needPlace(order: string, field: string, v: unknown): Vec3 {
  if (isPlace(v)) return v
  throw new Error(`${order} needs ${field}: a place as three numbers in metres, [x, y, z] with y up, like [0, 0, 2]`)
}

function optNumber(order: string, field: string, v: unknown): number | undefined {
  if (v === undefined) return undefined
  if (finite(v)) return v
  if (field === 'at') throw new Error(`${order} needs at as a number, not ${String(v)}`)
  throw new Error(`${order}.${field} must be a finite number, got ${String(v)}`)
}

const GO_FIELDS = ['to', 'via', 'gap', 'gait', 'speed', 'seconds', 'turn', 'facing', 'at']

function checkGo(o: Record<string, unknown>): void {
  const unknown = Object.keys(o).filter((field) => !GO_FIELDS.includes(field))
  if (unknown.length) {
    throw new Error(
      `go has no ${unknown.join(', ')}. Its fields: ${GO_FIELDS.join(', ')}. To step back or aside write the place and turn: false, like { go: { to: [0, 0, -1], turn: false } }`,
    )
  }
  if (o.turn !== undefined && typeof o.turn !== 'boolean') {
    throw new Error(
      'turn in go is false (they step back or aside and go on facing where they face) or true (they turn towards the way first): for what they face when they are there write facing',
    )
  }
  if (o.via !== undefined && (!Array.isArray(o.via) || !o.via.every(isPlace))) {
    throw new Error('go.via must be a list of places [x, y, z] in metres, like [[0, 0, 1], [1, 0, 2]]')
  }
  if (o.facing !== undefined && !finite(o.facing) && !isPlace(o.facing)) {
    throw new Error('go.facing must be degrees (a finite number) or a place [x, y, z]')
  }
  optNumber('go', 'gap', o.gap)
  optNumber('go', 'speed', o.speed)
  optNumber('go', 'seconds', o.seconds)
}

/** How they stepped on a straight way that ends then, in words, and what they faced: nothing when they went ahead. */
function unturned(actor: Actor, from: Vec3, at: number, ends: number): string | undefined {
  const last = actor.placeAt(ends)
  const [x, , z] = last.at
  const [dx, dz] = [x - from[0], z - from[2]]
  const half = Math.hypot(dx, dz) / 2
  if (half < 0.01) return undefined
  let low = at
  let high = ends
  for (let i = 0; i < 30; i++) {
    const mid = (low + high) / 2
    const [px, , pz] = actor.placeAt(mid).at
    if (Math.hypot(px - x, pz - z) < half) high = mid
    else low = mid
  }
  const { facing } = actor.placeAt((low + high) / 2)
  const off = near(0, headingOf(dx, dz) - facing)
  if (Math.abs(off) <= 60) return undefined
  const aside = off > 0 ? 'to their left' : 'to their right'
  const where = Math.abs(off) < 110 ? aside : Math.abs(off) > 160 ? 'back' : `back and ${aside}`
  const turns = Math.abs(near(facing, last.facing) - facing) > 0.5 ? `, then turns to ${degrees(last.facing)}` : ''
  return `steps ${where}, still facing ${degrees(facing)}${turns}`
}

/** What agents are told about orders: the names, their fields and what they answer. */
export function ordersGuide(): string {
  return [
    'Orders are data, one name with its fields. Places are [x, y, z] in metres, y up; they start at the origin and',
    'face +z. `at` is the second an order begins (left out: now), `until` the second it ends (left out: it stays).',
    `- { go: { to: [0, 0, 3], gait: "walk" } }  gaits: ${Object.keys(GAITS).join(', ')} (about 0.9, 1.2, 1.7, 3, 4.7 and 7 m/s; a sprint is at full speed after 10 m and stops over 10 m; runners are slower where a way bends tightly, and walk when speed or seconds make it less than 1.5 m/s); also via: [[x, y, z], …], gap, speed (m/s) or seconds (there after so many, a turn towards the way included), facing (degrees or a place)`,
    '- { go: { to: [0, 0, -0.4] } }  up to 0.5 m behind or beside them they step back or aside and go on facing where they face; farther off they turn and walk there. { go: { to: [0, 0, -2], turn: false } } backs off however far, turn: true turns also for a short way; which way it is follows from `to`',
    '- { turn: 90 }  on the spot, to degrees (0 looks along +z, positive to +x) or to a place',
    '- { look: [1, 1.6, 2] }  eyes, then head, then chest; { look: { facing: 90, up: 10 } } a direction; { look: null } lets go',
    '- { sit: { height: 0.45 } }  on a seat right behind them, or on: { at: [x, height, z], facing }; { stand: {} } gets up',
    `- { feel: "happy" }  or { feel: { name: "sad", value: 0.6 } }; feelings: ${FEELING_NAMES.join(', ')}; { feel: "calm" } ends them`,
    `- { gesture: "wave" }  gestures: ${GESTURE_NAMES.join(', ')}; hand: "left" for the other hand; until: for longer`,
    '- { gesture: { seconds: 2, keys: [{ at: 0.2, reach: { right: { at: [-0.2, 0.17, 0.36], fingers: [0, 1, 0], palm: [0, 0, 1] } }, hands: { right: "open" }, ease: "out" }, { at: 0.8, … }] } }  a gesture of their own: each key is a moment, at a share of its time. reach puts the middle of a hand so many metres to their left, up and forward of the chest (from: another joint, as "right_eye", "hips", "left_hand"), fingers and palm say where they face, elbow where the elbow points',
    `  more in a key: hands: a shape (${HAND_SHAPE_NAMES.join(', ')}) or finger by finger { index: 0, thumb: 1 } from 0 straight to 1 closed; head: [down, to their left, tilted] in degrees; ease: to the next key (${EASES.join(', ')}). repeat: true goes on between the first and the last key; hand: "left" mirrors all of it`,
    '- { point: [2, 1, 3] }  with a straight arm; { reach: { to: [0.3, 1.1, 0.4], hand: "left" } } puts a hand there',
    '- { take: { thing: "cup", from: [-0.2, 0.75, 0.4] } }  the hand goes to where a thing of yours stands (its zero point), closes round it and carries it upright before them; first go there, about 0.4 m away and facing it. facing: degrees it is turned there; by: [0, 0.05, 0] the point of it they hold; thick: 0.06 how thick it is there; carry: "hanging" for a bag, at the end of the arm; hand: "left". Without from it is in the hand from then on: { take: { thing: "bag", hand: "left", carry: "hanging" } }',
    '- { put: { thing: "cup", to: [0.3, 0.75, 2.4] } }  puts down what they hold, standing at that place; taken again, it needs no from',
    `- { pose: "squat" }  poses: ${Object.keys(POSES).join(', ')}; { pose: "none" } lets go`,
    '- { say: "Good morning!" }  the mouth moves for the text, without sound',
    '- { face: { shape: "jaw_drop", amount: 0.5 } }  one shape of the face by hand',
  ].join('\n')
}

/** Gives an actor one order that came as data. `now` is the second for orders that do not say `at`. */
export function tell(actor: Actor, order: Order, now = 0): Answer {
  const names = Object.keys(fields(order))
  if (names.length !== 1 || !(ORDER_NAMES as readonly string[]).includes(names[0]!)) {
    throw new Error(
      `An order is one name with its fields, like { go: { to: [0, 0, 2] } }. The names are: ${ORDER_NAMES.join(', ')}${names.length ? `; this has: ${names.join(', ')}` : ''}`,
    )
  }
  const name = names[0] as (typeof ORDER_NAMES)[number]
  const given = (order as Record<string, unknown>)[name]
  const o = fields(given)
  const at = optNumber(name, 'at', o.at) ?? (finite(now) ? now : optNumber(name, 'at', now)!)
  const until = optNumber(name, 'until', o.until)
  const who = actor.figure.name ?? 'The person'
  const lasting = until === undefined ? 'from then on' : `until ${s(until)}`
  const hand = o.hand === 'left' || o.hand === 'right' ? o.hand : undefined
  switch (name) {
    case 'go': {
      const to = needPlace('go', 'to', o.to)
      const gait = (o.gait as Gait | undefined) ?? 'walk'
      checkGo(o)
      const { at: from } = actor.placeAt(Math.max(at, actor.busyUntil))
      const ends = actor.go({
        ...(o as { gait?: Gait; speed?: number; seconds?: number; turn?: boolean; gap?: number; via?: Vec3[] }),
        at,
        to,
        gait,
        facing: o.facing as number | Vec3 | undefined,
      })
      const far = Math.hypot(to[0] - from[0], to[2] - from[2])
      const how = o.via === undefined ? unturned(actor, from, at, ends) : undefined
      const text = how
        ? `${who} goes to ${place(to)}, about ${m(far)}, and ${how}`
        : `${who} goes to ${place(to)} at a ${gait}, about ${m(far)}`
      return { text: `${text}; there at ${s(ends)}.`, ends }
    }
    case 'turn': {
      const to = finite(given) || isPlace(given) ? given : (o.to as number | Vec3)
      if (!finite(to) && !isPlace(to))
        throw new Error('turn needs to: degrees (0 looks along +z, positive turns to +x) or a place [x, y, z]')
      const ends = actor.turn({ at, to, seconds: o.seconds as number | undefined })
      return { text: `${who} turns to ${typeof to === 'number' ? `${to}°` : place(to)}; done at ${s(ends)}.`, ends }
    }
    case 'look': {
      const to = isPlace(given) ? given : (o.to as Vec3 | null | undefined)
      if (isPlace(to)) {
        actor.look(to, { at, until })
        return { text: `${who} looks at ${place(to)} from ${s(at)}, ${lasting}.`, ends: until ?? at }
      }
      if (o.facing !== undefined) {
        const facing = optNumber('look', 'facing', o.facing)!
        const up = optNumber('look', 'up', o.up) ?? 0
        actor.look({ facing, up }, { at, until })
        return { text: `${who} looks towards ${facing}° from ${s(at)}, ${lasting}.`, ends: until ?? at }
      }
      if (given === null || to === null) {
        actor.look(null, { at })
        return { text: `${who} looks at nothing in particular from ${s(at)}.`, ends: at }
      }
      throw new Error(
        'look needs a place [x, y, z], or { facing: degrees, up: degrees } for a direction, or null to let go',
      )
    }
    case 'sit': {
      const height = optNumber('sit', 'height', o.height)
      const on = o.on as Seat | undefined
      if (on && (!isPlace(on.at) || !finite(on.facing))) {
        throw new Error(
          'sit on a seat needs on: { at: [x, height, z], facing: degrees }: the middle of the seat, and where one looks who sits on it',
        )
      }
      const seated = actor.sit({ at, height, on })
      const ends = until === undefined ? seated : actor.stand({ at: Math.max(until, seated) })
      const up = until === undefined ? 'stays seated until { stand: {} }' : `gets up at ${s(Math.max(until, seated))}`
      return {
        text: `${who} sits down, seated at ${s(seated)}; ${up}.`,
        ends,
      }
    }
    case 'stand': {
      const ends = actor.stand({ at })
      return { text: `${who} stands at ${s(ends)}.`, ends }
    }
    case 'feel': {
      const feeling = typeof given === 'string' ? given : (o.name as string)
      if (feeling === 'calm') {
        actor.calm({ at })
        return { text: `${who} is calm from ${s(at)}: the feelings told before fade.`, ends: at }
      }
      const value = optNumber('feel', 'value', o.value) ?? 1
      actor.feel(feeling as Feeling, value, {
        at,
        until,
        rise: optNumber('feel', 'rise', o.rise),
        fall: optNumber('feel', 'fall', o.fall),
      })
      return { text: `${who} feels ${feeling} (${value}) from ${s(at)}, ${lasting}.`, ends: until ?? at }
    }
    case 'face': {
      const amount = optNumber('face', 'amount', o.amount) ?? 1
      actor.face(o.shape as ShapeName, amount, {
        at,
        until,
        rise: optNumber('face', 'rise', o.rise),
        fall: optNumber('face', 'fall', o.fall),
      })
      const shape = SHAPES.indexOf(o.shape as ShapeName)
      // Asked for by hand and not there: nothing would show, and nobody would know why.
      if (!actor.figure.parts.some(({ shapes }) => shapes.some((one) => one.shape === shape))) {
        return { text: `${who} has no shape ${String(o.shape)} in the face: nothing shows.`, ends: until ?? at }
      }
      return { text: `The shape ${String(o.shape)} is at ${amount} from ${s(at)}, ${lasting}.`, ends: until ?? at }
    }
    case 'gesture': {
      if (typeof given !== 'string' && o.name === undefined) {
        if (!Array.isArray(o.keys)) {
          throw new Error(
            `gesture needs a name (${GESTURE_NAMES.join(', ')}) or one of their own as { seconds, keys: […] }, like { gesture: "wave" }`,
          )
        }
        // One of their own: all that is not about when and which hand is the gesture.
        const { at: _at, until: _until, hand: _hand, ...own } = o
        const ends = actor.gesture(own as unknown as Gesture, { at, until, hand })
        return { text: `${who} does a gesture of ${o.keys.length} keys from ${s(at)} until ${s(ends)}.`, ends }
      }
      const gesture = (typeof given === 'string' ? given : o.name) as GestureName
      const ends = actor.gesture(gesture, { at, until, hand })
      return { text: `${who} does "${gesture}" from ${s(at)} until ${s(ends)}.`, ends }
    }
    case 'point':
    case 'reach': {
      const to = needPlace(name, 'to', isPlace(given) ? given : o.to)
      if (name === 'point') actor.point(to, { at, until, hand })
      else actor.reach(to, { at, until, hand })
      const ends = name === 'point' ? (until ?? at + 2) : (until ?? at)
      const what = name === 'point' ? 'points at' : 'puts the hand to'
      return {
        text: `${who} ${what} ${place(to)} with the ${hand ?? 'nearer'} hand from ${s(at)}, ${name === 'point' ? `until ${s(ends)}` : lasting}.`,
        ends,
      }
    }
    case 'take':
      return takeOrder(actor, typeof given === 'string' ? { thing: given } : o, at)
    case 'put':
      return putOrder(actor, o, at)
    case 'pose': {
      if (given === null || given === 'none' || o.name === 'none') {
        actor.pose(null, { at })
        return { text: `${who} lets go of the pose at ${s(at)}.`, ends: at }
      }
      const pose = (typeof given === 'string' ? given : o.name) as PoseName | undefined
      if (typeof pose !== 'string') {
        throw new Error(`pose needs name: one of ${Object.keys(POSES).join(', ')}, or "none" to let go`)
      }
      actor.pose(pose, { at, until, blend: optNumber('pose', 'blend', o.blend) })
      return { text: `${who} takes the pose "${pose}" from ${s(at)}, ${lasting}.`, ends: until ?? at }
    }
    case 'say': {
      const text = typeof given === 'string' ? given : o.text
      if (typeof text !== 'string') throw new Error('say needs the text: { say: "Good morning!" }')
      const ends = actor.say(text, { at, speed: o.speed as number | undefined })
      return { text: `${who} says it from ${s(at)} until ${s(ends)}.`, ends }
    }
  }
}
