import { type Actor, type Answer, createActor, type Order, tell } from '../src/act/index.js'

/**
 * Tells an order as the page does: one feeling and one pose at a time, the one before fades when the new one comes. An order
 * that is refused ends nothing, so somebody else of the same body hears it first.
 */
export function tellOne(actor: Actor, order: Order, now: number): Answer {
  const [name, fields] = Object.entries(order)[0] ?? []
  if (name === 'pose' || name === 'feel') {
    tell(createActor(actor.figure), order, now)
    // A name alone has no fields (but a string has a method `at`).
    const when: { at?: number | null; until?: number | null } = fields && typeof fields === 'object' ? fields : {}
    const { at, until } = when
    if (name === 'pose') actor.pose(null, { at: at ?? now })
    else if (until === undefined || until === null) actor.calm({ at: at ?? now })
  }
  return tell(actor, order, now)
}
