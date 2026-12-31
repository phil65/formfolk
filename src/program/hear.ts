/** What a program gets of a person: the text with everything filled in, and chance by name. */
import { lipsOf } from '../puppet/look.js'
import { BUILDS, sharesOf, USUAL_SHARES } from '../puppet/sizes.js'
import type { PersonDice } from '../draft/dice.js'
import type { MeasureName } from '../figure/types.js'
import { chance, type Who } from '../person/dice.js'
import { nameOf, type Problem } from '../person/problem.js'
import { isRecord, MEASURE_NAMES, USUAL } from '../person/shapes.js'
import type { Garment, Person } from '../person/types.js'
import { over, wearOf } from '../person/usual.js'
import type { FigureDice, HeardGarment, HeardPerson } from './types.js'

/** Two measures a puppet has no place for, as shares of the height. */
const SHARES: Partial<Record<MeasureName, number>> = { ...USUAL_SHARES, underbust: 0.55, neck: 0.23 }
const tidy = (n: number) => Math.round(n * 1e4) / 1e4

/** Nobody throws here: what is left out is the average. */
const still = { chance: () => 0, normal: () => 0 }
const STILL: PersonDice = { ...still, body: still, face: still }

function bodyOf(person: Person, height: number): HeardPerson['body'] {
  const { body = {} } = person
  const shares: Partial<Record<MeasureName, number>> = sharesOf(person, height, STILL)
  // The ribs are as stout as the chest.
  const ribs = shares.chest ?? 1
  const measures = MEASURE_NAMES.map((name) => {
    const usual = height * (SHARES[name] ?? 1) * (shares[name] ?? (name === 'underbust' ? ribs : 1))
    return [name, body[name] ?? tidy(name === 'height' ? height : usual)]
  })
  return Object.fromEntries(measures) as HeardPerson['body']
}

function garmentOf(garment: Garment): HeardGarment {
  if (garment.kind === 'custom') {
    return {
      kind: 'custom',
      from: garment.from,
      color: garment.color ?? USUAL.custom.color,
      fit: garment.fit ?? USUAL.fit,
      values: garment.values ? { ...garment.values } : {},
    }
  }
  const usual = USUAL[garment.kind]
  if ('soleColor' in usual) return over<object>({ shaft: 0, ...usual }, garment) as HeardGarment
  const fit = { fit: USUAL.fit }
  if (garment.kind === 'dress') return over<object>({ ...fit, belt: '', ...usual }, garment) as HeardGarment
  if ('flare' in usual) return over<object>({ ...fit, ...usual }, garment) as HeardGarment
  return over<object>({ ...fit, open: false, ...usual }, garment) as HeardGarment
}

/** Every field a text says itself, by its path; `wear` also when it is empty. */
function givenIn(value: unknown, path: Problem['path'] = []): string[] {
  if (value === undefined) return []
  const own = path.length === 1 && path[0] === 'wear' ? ['wear'] : []
  if (Array.isArray(value)) return [...own, ...value.flatMap((one, i) => givenIn(one, [...path, i]))]
  if (!isRecord(value)) return [nameOf(path)]
  return Object.entries(value).flatMap(([key, one]) => givenIn(one, [...path, key]))
}

/**
 * A person as a figure program hears them: a copy with every field filled in, by what `USUAL` says and by an average
 * body. `given` lists what the text said itself. Takes a person that `checkPerson` has no error for.
 *
 * Experimental, as all of figure programs.
 */
export function heardOf(person: Person): HeardPerson {
  const { face = {} } = person
  const build = person.body?.build ?? USUAL.build
  const height = person.body?.height ?? BUILDS[build].height
  const skin = over(USUAL.skin, person.skin)
  const hair = over(USUAL.hair, person.hair)
  const { look: _look, version: _version, ...told } = person
  return structuredClone({
    ...{ name: person.name ?? '', seed: person.seed ?? 0, build, height, body: bodyOf(person, height) },
    face: {
      shape: over({ width: 0, length: 0, depth: 0 }, face.shape),
      jaw: over({ width: 0, chin: 0, height: 0 }, face.jaw),
      cheeks: over({ width: 0, full: 0 }, face.cheeks),
      nose: over({ length: 0, width: 0, depth: 0 }, face.nose),
      mouth: over({ width: 0, full: 0, color: lipsOf(person, skin.color) }, face.mouth),
      eyes: over({ size: 0, apart: 0, tilt: 0, color: USUAL.eyes }, face.eyes),
      brows: over({ height: 0, thick: 0, color: hair.color }, face.brows),
      ears: over({ size: 0 }, face.ears),
    },
    style: over({ head: 1, eyes: 1, hands: 1, feet: 1, plain: 0 }, person.style),
    ...{ skin, hair, wear: wearOf(person).map(garmentOf) },
    manner: person.manner ?? USUAL.manner,
    given: givenIn(told),
  })
}

/** A number from 0 to 1 for a name. */
export type Roll = (name: string) => number

/**
 * Chance for a person in a program: from 0 to 1 (not included), always the same for the same person, program and name.
 * `program` is its name (`programOf(person).name`), so that two programs throw differently.
 */
export function rollOf(person: Person, program: string): Roll {
  const { seed = 0, body, face } = person
  // A body or a face with a seed of its own is another person too.
  const own: Who = [
    ...(body?.seed === undefined ? [] : ['body', body.seed]),
    ...(face?.seed === undefined ? [] : ['face', face.seed]),
  ]
  return (name) => chance(seed, program, ...own, name)
}

/** The dice a program is handed, for who runs one without a sandbox that makes them of a roll itself. */
export const figureDice = (roll: Roll): FigureDice => ({
  between: (name, from, to) => from + (to - from) * roll(name),
  whole: (name, from, to) => from + Math.floor(roll(name) * (to - from + 1)),
  pick: (name, list) => list[Math.floor(roll(name) * list.length)]!,
  chance: (name, share) => roll(name) < share,
})
