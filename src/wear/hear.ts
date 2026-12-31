/** What a garment program gets of a body: measures, vertical levels, heights, garment entry fields, and chance. */
import type { BodyFacts } from '../figure/types.js'
import { MEASURE_NAMES, USUAL } from '../person/shapes.js'
import type { CustomGarment, LookValues, Person } from '../person/types.js'
import { over } from '../person/usual.js'
import { figureDice, type Roll, rollOf } from '../program/hear.js'
import { bodyOf, heightOf, jointAt, levelOf } from './body.js'
import { HIPS, WAIST } from './components.js'
import type { HeardBody, WearDice } from './program-types.js'

/** A garment program as a host brings it: formfolk runs no code from a file by itself. */
export interface WearProgram {
  /** `cape` of `cape.wear.ts`: its dice go by it. */
  name: string
  /**
   * Runs the function of the `.wear.ts` file with the heard body, dice made of `roll` (`wearDice`, or those of a
   * sandbox), and the program's options (`values` over their defaults). Returns `Piece[]`, or throws.
   */
  make(body: HeardBody, roll: Roll, values: LookValues): unknown
}

const tidy = (n: number) => Math.round(n * 1e4) / 1e4

/**
 * Plain body data handed to a `.wear.ts` garment program: measures, vertical levels on the torso scale, landmark
 * heights in metres, style factors, and the garment entry's own `color` and `fit`.
 */
export function heardBodyOf(
  facts: BodyFacts,
  person: Person = {},
  entry?: Pick<CustomGarment, 'color' | 'fit' | 'values'>,
): HeardBody {
  const body = bodyOf(facts)
  const shoulder = (jointAt(facts, 'left_arm')[1] + jointAt(facts, 'right_arm')[1]) / 2
  const hipY = (jointAt(facts, 'left_leg')[1] + jointAt(facts, 'right_leg')[1]) / 2
  const knee = (jointAt(facts, 'left_knee')[1] + jointAt(facts, 'right_knee')[1]) / 2
  const ankle = (jointAt(facts, 'left_foot')[1] + jointAt(facts, 'right_foot')[1]) / 2
  const waistY = heightOf(body, WAIST)
  const hipsY = heightOf(body, HIPS)
  const measures = Object.fromEntries(
    MEASURE_NAMES.map((name) => [name, tidy(facts.measures[name])]),
  ) as HeardBody['body']
  const given: string[] = []
  if (entry?.color !== undefined) given.push('color')
  if (entry?.fit !== undefined) given.push('fit')
  if (entry?.values) {
    for (const key of Object.keys(entry.values)) given.push(`values.${key}`)
  }
  return structuredClone({
    name: person.name ?? '',
    seed: person.seed ?? 0,
    build: person.body?.build ?? USUAL.build,
    height: tidy(facts.measures.height),
    body: measures,
    levels: {
      waist: WAIST,
      hips: HIPS,
      crotch: 1,
      thigh: tidy(levelOf(body, (hipY + knee) / 2)),
      knee: tidy(levelOf(body, knee)),
      calf: tidy(levelOf(body, (knee + ankle) / 2)),
      ankle: tidy(levelOf(body, ankle)),
      floor: tidy(levelOf(body, 0)),
    },
    heights: {
      neck: tidy(body.top),
      shoulder: tidy(shoulder),
      waist: tidy(waistY),
      hips: tidy(hipsY),
      crotch: tidy(body.crotch),
      knee: tidy(knee),
      ankle: tidy(ankle),
    },
    style: over({ head: 1, eyes: 1, hands: 1, feet: 1, plain: 0 }, person.style),
    garment: {
      color: entry?.color ?? USUAL.custom.color,
      fit: entry?.fit ?? USUAL.fit,
    },
    given,
  })
}

/** Named dice roll for a garment program: always the same for the same person, program name, and decision name. */
export const wearRollOf = (person: Person, program: string): Roll => rollOf(person, `wear:${program}`)

/** The dice a garment program is handed, for who runs one without a sandbox that makes them of a roll itself. */
export const wearDice = (roll: Roll): WearDice => figureDice(roll)
