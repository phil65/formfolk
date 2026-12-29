/** A look that is a program: which file it is, and what it is told. */
import { fileMistake, isOptionName, isOptionValue, isRecord } from './shapes.js'
import type { FigureFile, LookValues, Person } from './types.js'

export interface LookProgram {
  /**
   * The file as the text names it: `figures/blocks.figure.ts` and `../styles/blocks.figure.ts` from where the text is,
   * `/styles/blocks.figure.ts` from a root. Only how it is written is checked: the host says where it may lead.
   */
  from: FigureFile
  /** Its name without folder and ending, `blocks`: for `FigureProgram.name`, which its dice go by. */
  name: string
  /** What the text sets of its options. */
  values: LookValues
}

/** What of some data can be told to a program: values of one word or number each, by names an option can have. */
export const valuesIn = (given: unknown): LookValues =>
  Object.fromEntries(
    Object.entries(isRecord(given) ? given : {}).filter(
      (one): one is [string, LookValues[string]] => isOptionName(one[0]) && isOptionValue(one[1]),
    ),
  )

/**
 * The program that draws somebody, for the host that finds and runs it; nothing for a look that formfolk builds. It may be
 * asked about data that is not checked yet: a look with a mistake in it names no program, and `checkPerson` says why.
 */
export function programOf(person: Pick<Person, 'look'> | null | undefined): LookProgram | undefined {
  const look: unknown = person?.look
  const { from, values } = isRecord(look) ? look : { from: look }
  if (typeof from !== 'string' || fileMistake('look', from)) return undefined
  return { from: from as FigureFile, name: nameOfProgram(from), values: valuesIn(values) }
}

/** `figures/blocks.figure.ts` is `blocks`. */
export const nameOfProgram = (file: string): string => file.replace(/^.*[/\\]/s, '').replace(/\.figure\.[jt]s$/, '')
