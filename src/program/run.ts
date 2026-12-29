/** From a program and a person to a figure. */
import { buildDraft } from '../draft/build.js'
import { checkDraft } from '../draft/check.js'
import type { Draft } from '../draft/types.js'
import type { Figure } from '../figure/types.js'
import { programOf, valuesIn } from '../person/look.js'
import { type Problem, reasonOf } from '../person/problem.js'
import { isRecord } from '../person/shapes.js'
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

/**
 * Every option at its default: a program gets its values over these. Takes what a file exports as it is: what is no option,
 * or has no default, is left out.
 */
export const usualValues = (options: FigureOptions = {}): LookValues =>
  valuesIn(
    Object.fromEntries(
      Object.entries(isRecord(options) ? options : {}).map(([name, option]) => [
        name,
        isRecord(option) ? option.default : undefined,
      ]),
    ),
  )

/** The line an error says it is from, if it does. */
function lineOf(thrown: unknown): number | undefined {
  try {
    const { line } = Object(thrown) as { line?: unknown }
    return Number.isInteger(line) ? (line as number) : undefined
  } catch {
    return undefined
  }
}
const problem = (message: string): ProgramProblem => ({ message, severity: 'error', path: [] })
function failed(thrown: unknown, program: string): ProgramProblem {
  const line = lineOf(thrown)
  const where = line === undefined ? '' : ` in line ${line}`
  return {
    ...problem(`the program ${program} failed${where}: ${reasonOf(thrown)}`),
    ...(line !== undefined && { line }),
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
  let heard: HeardPerson
  let roll: Roll
  try {
    ;[heard, roll] = [heardOf(person), rollOf(person, program.name)]
  } catch (error) {
    const say = `the person can not be heard (${reasonOf(error)}): look for mistakes with checkPerson before`
    return { problems: [problem(say)] }
  }
  let draft: unknown
  try {
    draft = await program.make(heard, roll, { ...values })
  } catch (error) {
    return { problems: [failed(error, program.name)] }
  }
  if (draft === undefined || draft === null) {
    return { problems: [problem(`the program ${program.name} gave nothing: its function has to return the draft`)] }
  }
  const problems = checkDraft(draft)
  if (problems.length) return { draft, problems }
  try {
    return { figure: buildDraft(draft as Draft, person), draft: draft as Draft, problems: [] }
  } catch (error) {
    return { draft, problems: [problem(reasonOf(error))] }
  }
}
