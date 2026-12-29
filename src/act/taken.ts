/**
 * The second each thing is in an actor's hand for the first time: `placeThing` of `formfolk/three` asks it for a thing
 * that several people take. Kept apart from `told.ts` on purpose: once `formfolk/three` imports that module, the build
 * puts it in another shared file than the actor, the two then each carry a `Told`, and the `.aot.ts` files are left out.
 */
const FIRST = new WeakMap<object, Map<string, number>>()

export function keepTaken(actor: object, thing: string, second: number): void {
  const theirs = FIRST.get(actor) ?? new Map<string, number>()
  FIRST.set(actor, theirs)
  theirs.set(thing, Math.min(second, theirs.get(thing) ?? Infinity))
}

/** Infinity for who never has it. */
export const firstTaken = (actor: object, thing: string): number => FIRST.get(actor)?.get(thing) ?? Infinity
