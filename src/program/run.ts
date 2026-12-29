/** From a program and a person to a figure. */
import { buildDraft } from '../draft/build.js'
import { checkDraft } from '../draft/check.js'
import type { Draft } from '../draft/types.js'
import type { Figure } from '../figure/types.js'
import { programOf } from '../person/look.js'
import type { Problem } from '../person/problem.js'
import type { LookValues, Person } from '../person/types.js'
import { heardOf, type Roll, rollOf } from './hear.js'
import type { FigureOptions, HeardPerson } from './types.js'

/** A program as a host brings it: formfolk runs no code from a file by itself. */
export interface FigureProgram {
  /** `blocks` of `blocks.figure.ts`: its dice go by it. */
  name: string
  /**
   * Runs the function of the file: with the person, with dice made of `roll` (`figureDice`, or those of a sandbox), and
   * with the program's options, `values` over their defaults (`usualValues`). Gives what it gives, or throws.
   */
  make(person: HeardPerson, roll: Roll, values: LookValues): unknown
}

/** What is wrong with what a program made, or that it failed: then with its line, if the error has one. */
export interface ProgramProblem extends Problem {
  /** The line in the program. */
  line?: number
}

/** A figure, or what is wrong. */
export type Drawn =
  | { figure: Figure; draft: Draft; problems: [] }
  /** `draft`: what the program gave, when it gave something. */
  | { figure?: undefined; draft?: unknown; problems: ProgramProblem[] }

/** Every option at its default: a program gets its values over these. */
export const usualValues = (options: FigureOptions = {}): LookValues =>
  Object.fromEntries(Object.entries(options).map(([name, { default: usual }]) => [name, usual]))

const failed = (error: unknown, program: string): ProgramProblem => {
  const { line, message } = (typeof error === 'object' && error !== null ? error : {}) as {
    line?: unknown
    message?: unknown
  }
  const at = typeof line === 'number' ? line : undefined
  const what = typeof message === 'string' && message ? message : String(error)
  return {
    message: `the program ${program} failed${at === undefined ? '' : ` in line ${at}`}: ${what}`,
    ...{ severity: 'error', path: [] },
    ...(at !== undefined && { line: at }),
  }
}

/**
 * A person as a program draws them: the program is run once with the person filled in (`heardOf`) and their chance
 * (`rollOf`), what it gives is checked (`checkDraft`) and built (`buildDraft`). It never throws for what a program does: a
 * program that fails and a draft with mistakes come back as `problems`, and there is no figure then.
 *
 * `values`: options that are set; without them, those in the person's own `look`.
 *
 * Experimental, as all of figure programs.
 */
export async function runProgram(
  program: FigureProgram,
  person: Person,
  values: LookValues = programOf(person)?.values ?? {},
): Promise<Drawn> {
  let draft: unknown
  try {
    draft = await program.make(heardOf(person), rollOf(person, program.name), { ...values })
  } catch (error) {
    return { problems: [failed(error, program.name)] }
  }
  if (draft === undefined || draft === null) {
    const say = `the program ${program.name} gave nothing: its function has to return the draft`
    return { problems: [{ message: say, severity: 'error', path: [] }] }
  }
  const problems = checkDraft(draft)
  if (problems.length) return { draft, problems }
  try {
    return { figure: buildDraft(draft as Draft, person), draft: draft as Draft, problems: [] }
  } catch (error) {
    return { draft, problems: [{ message: (error as Error).message, severity: 'error', path: [] }] }
  }
}
