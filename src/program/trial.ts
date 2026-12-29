/** A program tried out on people: at its usual options, and with each option at its ends. */
import type { Draft } from '../draft/types.js'
import type { Figure } from '../figure/types.js'
import { isOptionValue, isRecord } from '../person/shapes.js'
import type { LookValues } from '../person/types.js'
import { type TestPerson, TEST_PEOPLE } from './people.js'
import { rehearse } from './rehearse.js'
import { type FigureProgram, type ProgramProblem, runProgram, usualValues } from './run.js'
import type { FigureOption, FigureOptions } from './types.js'

export interface TrialOptions {
  /** What the file exports as `options`. */
  options?: FigureOptions
  /** Without: `TEST_PEOPLE`. */
  people?: readonly TestPerson[]
  /** `false`: only the usual options. */
  ends?: boolean
}
/** One person drawn once. */
export interface TrialRun {
  who: string
  /** The option that is at one of its ends; none: all are as usual. */
  set?: { name: string; value: LookValues[string] }
  problems: ProgramProblem[]
  /** Milliseconds the program took. */
  time: number
  /** 0 when there is no figure. */
  vertices: number
  /** For pictures: only of runs without a problem; the figure only of those at the usual options. */
  draft?: Draft
  figure?: Figure
}
export interface Trial {
  program: string
  /** Everybody at the usual options first, in the order of the people. */
  runs: TrialRun[]
  /** True when no run has a problem. */
  fine: boolean
  /** For whoever writes the program: what is wrong and with whom, the same mistake once, then a line that sums it up. */
  text: string
}

/** The values an option is tried at: both ends of a number, every word, both of a switch. None for what is no option. */
function endsOf(option: FigureOption): LookValues[string][] {
  const wordsOf = (one: unknown): unknown[] => (isRecord(one) && Array.isArray(one.enum) ? one.enum : [])
  if (!isRecord(option)) return []
  if (option.type === 'boolean') return [false, true]
  if (option.type !== 'string') return [option.minimum, option.maximum].filter(isOptionValue)
  const either: unknown = 'anyOf' in option ? option.anyOf : []
  return ('enum' in option ? wordsOf(option) : Array.isArray(either) ? wordsOf(either[0]) : []).filter(isOptionValue)
}

const NAMED = 3
/** `Anna, Bruno and 4 more`. */
const some = (names: readonly string[]) =>
  names.length > NAMED + 1 ? `${names.slice(0, NAMED).join(', ')} and ${names.length - NAMED} more` : names.join(', ')

function textOf(program: string, runs: readonly TrialRun[], people: number): string {
  // The same mistake with many people is one: said once, with who has it.
  const found = new Map<string, string[]>()
  for (const { who, set, problems } of runs) {
    const name = set ? `${who} (${set.name}: ${set.value})` : who
    for (const { message } of problems) found.set(message, [...(found.get(message) ?? []), name])
  }
  const wrong = [...found].map(([message, names]) => `- ${some(names)}: ${message}`)
  const bad = runs.filter(({ problems }) => problems.length).length
  const most = (list: number[]) => Math.round(Math.max(0, ...list))
  const time = most(runs.map((one) => one.time))
  const vertices = most(runs.map((one) => one.vertices)).toLocaleString('en-US')
  const ran =
    runs.length === people
      ? `${people} people`
      : `${people} people, ${runs.length} figures with every option at its ends`
  const sum = `${program}: ${ran}, ${bad ? `${bad} with something to fix` : 'nothing to fix'}; up to ${time} ms in the program and ${vertices} vertices a figure`
  return [...wrong, sum].join('\n')
}

/**
 * Runs a program for people it should be able to draw, each through `runProgram` and `rehearse`: once at the usual options,
 * and once with every option at each of its ends, where kinds of people break. For the writer of a program and for tests.
 *
 * Experimental, as all of figure programs.
 */
export async function tryProgram(
  program: FigureProgram,
  { options = {}, people = TEST_PEOPLE, ends = true }: TrialOptions = {},
): Promise<Trial> {
  const usual = usualValues(options)
  const sets: TrialRun['set'][] = [
    undefined,
    ...Object.keys(ends ? usual : {}).flatMap((name) =>
      endsOf(options[name]!)
        .filter((value) => value !== usual[name])
        .map((value) => ({ name, value })),
    ),
  ]
  const runs: TrialRun[] = []
  for (const set of sets) {
    for (const { who, person } of people) {
      let time = 0
      const timed: FigureProgram = {
        name: program.name,
        make: async (...given) => {
          const start = performance.now()
          try {
            return await program.make(...given)
          } finally {
            time = performance.now() - start
          }
        },
      }
      const { figure, draft, problems } = await runProgram(timed, person, {
        ...usual,
        ...(set && { [set.name]: set.value }),
      })
      const wrong = figure ? rehearse(figure) : problems
      runs.push({
        ...{ who, ...(set && { set }), problems: wrong, time },
        vertices: figure?.parts.reduce((sum, { positions }) => sum + positions.length / 3, 0) ?? 0,
        ...(figure && !wrong.length && { draft: draft as Draft }),
        ...(figure && !wrong.length && !set && { figure }),
      })
    }
  }
  return {
    ...{ program: program.name, runs },
    fine: runs.every(({ problems }) => !problems.length),
    text: textOf(program.name, runs, people.length),
  }
}
