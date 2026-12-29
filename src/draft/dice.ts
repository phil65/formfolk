/** Chance for a look: by name, so that one more throw changes no other. */
import { chance, normal, type Who } from '../person/dice.js'
import type { Person } from '../person/types.js'
import { seedOf } from '../person/usual.js'

export interface Dice {
  /** From 0 to 1 (not included), always the same for the same words. */
  chance(...who: Who): number
  /** 0 on average, 1 the usual distance from it. Always 0 for a person without a seed: the average one. */
  normal(...who: Who): number
}
/** The dice of a person, and those of their body and their face, which may have seeds of their own. */
export interface PersonDice extends Dice {
  body: Dice
  face: Dice
}

/** `look`: its name, so that two looks throw differently. */
export function diceOf(person: Person, look: string): PersonDice {
  const by = (seed: number | undefined): Dice => ({
    chance: (...who) => chance(seed ?? 0, look, ...who),
    normal: (...who) => (seed === undefined ? 0 : normal(seed, look, ...who)),
  })
  return { ...by(person.seed), body: by(seedOf(person, 'body')), face: by(seedOf(person, 'face')) }
}
