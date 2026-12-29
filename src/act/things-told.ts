import type { Vec3 } from '../figure/types.js'
import type { Actor } from './actor.js'
import type { TakeOptions } from './things.js'

const TAKE_FIELDS = ['thing', 'from', 'facing', 'by', 'carry', 'thick', 'hand', 'at']
const PUT_FIELDS = ['thing', 'to', 'at']

function thingOf(order: 'take' | 'put', o: Record<string, unknown>, fields: string[]): string {
  const like =
    order === 'take'
      ? '{ take: { thing: "cup", from: [-0.2, 0.75, 0.4] } }'
      : '{ put: { thing: "cup", to: [0.2, 0.75, 0.4] } }'
  const unknown = Object.keys(o).filter((field) => !fields.includes(field))
  if (unknown.length)
    throw new Error(`${order} has no ${unknown.join(', ')}. Its fields: ${fields.join(', ')}, like ${like}`)
  if (typeof o.thing !== 'string' || !o.thing) throw new Error(`${order} needs thing: its name, like ${like}`)
  return o.thing
}

const s = (n: number) => `${Math.round(n * 10) / 10} s`
const place = (p: Vec3) => `[${p.map((n) => Math.round(n * 100) / 100).join(', ')}]`

/** `take` as data: what will happen, in words, and the second the thing is in the hand. */
export function takeOrder(actor: Actor, o: Record<string, unknown>, at: number): { text: string; ends: number } {
  const thing = thingOf('take', o, TAKE_FIELDS)
  const who = actor.figure.name ?? 'The person'
  const stood = actor.things.includes(thing) ? actor.thingAt(thing, at) : undefined
  const ends = actor.take(thing, { ...(o as Omit<TakeOptions, 'at'>), at })
  const { hand } = actor.thingAt(thing, ends)!
  const from = (o.from as Vec3 | undefined) ?? stood?.at
  const how = o.carry === 'hanging' ? 'hanging from the hand' : 'upright before them'
  if (!from) {
    const text = `${who} has "${thing}" in the ${hand} hand from ${s(ends)} on, ${how}; to have them reach for it write from, where it stands.`
    return { text, ends }
  }
  return {
    text: `${who} takes "${thing}" at ${place(from)} with the ${hand} hand from ${s(at)}, has it at ${s(ends)} and carries it ${how} until { put: … }.`,
    ends,
  }
}

/** `put` as data. */
export function putOrder(actor: Actor, o: Record<string, unknown>, at: number): { text: string; ends: number } {
  const thing = thingOf('put', o, PUT_FIELDS)
  const ends = actor.put(thing, { at, to: o.to as Vec3 })
  const who = actor.figure.name ?? 'The person'
  return { text: `${who} puts "${thing}" down at ${place(o.to as Vec3)}; it stands there at ${s(ends)}.`, ends }
}
