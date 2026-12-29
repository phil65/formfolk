import type { Object3D } from 'three'
import type { Actor } from '../act/actor.js'
import type { ThingNow } from '../act/things.js'
import { toldOf } from '../act/told.js'

/** The second an actor has a thing for the first time; Infinity for who never has it. */
const firstTaken = (actor: object, thing: string): number =>
  Math.min(Infinity, ...(toldOf(actor)?.holds ?? []).filter((one) => one.thing === thing).map(({ taken }) => taken))

/**
 * Puts a host's object where a thing is at a second: it stands, is in somebody's hand, or is hidden while nobody has it
 * yet. With several actors that take it one after the other, the one counts who touched it last, and before that the one
 * who has it first. The object has to hang
 * where the people do, on the stage itself say, and its zero point is where the hand holds it unless `by` says another.
 */
export function placeThing(object: Object3D, thing: string, actors: Actor | readonly Actor[], t: number): void {
  const all = 'thingAt' in actors ? [actors] : actors
  const theirs = all.filter((actor) => actor.things.includes(thing))
  if (!theirs.length) {
    throw new Error(`Nobody was told to take "${thing}": write actor.take("${thing}", { at, from: [x, y, z] }) before`)
  }
  const first = theirs.reduce((a, b) => (firstTaken(b, thing) < firstTaken(a, thing) ? b : a))
  let now: ThingNow | undefined = first.thingAt(thing, t)
  for (const actor of theirs) {
    const one = actor.thingAt(thing, t)
    if (one && one.since > (now?.since ?? -Infinity)) now = one
  }
  object.visible = now !== undefined
  if (!now) return
  object.position.set(...now.at)
  object.quaternion.set(...now.turn)
}
