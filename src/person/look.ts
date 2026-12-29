/** A look that is a program: which file it is, and what it is told. */
import type { FigureFile, LookValues, Person } from './types.js'

export interface LookProgram {
  /** The file as the text names it, `figures/blocks.figure.ts`: a path from where the text is. */
  from: FigureFile
  /** Its name without folder and ending, `blocks`: for `FigureProgram.name`, which its dice go by. */
  name: string
  /** What the text sets of its options. */
  values: LookValues
}

/** The program that draws somebody, for the host that finds and runs it; nothing for a look that formfolk builds. */
export function programOf(person: Pick<Person, 'look'> | null | undefined): LookProgram | undefined {
  const look = person?.look
  if (look === undefined || look === null || look === 'natural' || look === 'puppet') return undefined
  const { from, values = {} } = typeof look === 'string' ? { from: look } : look
  return { from, name: nameOfProgram(from), values }
}

/** `figures/blocks.figure.ts` is `blocks`. */
export const nameOfProgram = (file: string): string => file.replace(/^.*[/\\]/, '').replace(/\.figure\.[jt]s$/, '')
