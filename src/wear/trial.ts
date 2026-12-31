/** A garment program tried out on diverse bodies: at its usual options, and with each option at its ends. */
import { posed, POSES, type PoseName } from '../figure/pose.js'
import type { Figure, Part } from '../figure/types.js'
import type { Model } from '../model/read.js'
import { reasonOf } from '../person/problem.js'
import { isOptionValue, isRecord } from '../person/shapes.js'
import type { LookValues } from '../person/types.js'
import type { TestPerson } from '../program/people.js'
import { usualValues } from '../program/run.js'
import type { WearProgram } from './hear.js'
import type { Piece } from './piece.js'
import { runWearProgram, type WearProblem } from './program.js'
import type { WearOption, WearOptions } from './program-types.js'

/** Six diverse bodies for trying out a `.wear.ts` garment program quickly. */
export const WEAR_TEST_PEOPLE: readonly TestPerson[] = [
  {
    who: 'Anna',
    about: 'Average woman in shirt, trousers and shoes.',
    person: {
      name: 'Anna',
      body: { build: 'woman', height: 1.68, waist: 0.74 },
      wear: [{ kind: 'shirt' }, { kind: 'trousers' }, { kind: 'shoes' }],
    },
  },
  {
    who: 'Bruno',
    about: 'Tall broad man in sweater, trousers and boots.',
    person: {
      name: 'Bruno',
      body: { build: 'man', height: 1.92, chest: 1.12, waist: 0.96 },
      wear: [{ kind: 'sweater' }, { kind: 'trousers' }, { kind: 'boots' }],
    },
  },
  {
    who: 'Heavy',
    about: 'Stout woman with full bust and hips.',
    person: {
      name: 'Heavy',
      body: { build: 'woman', height: 1.64, chest: 1.24, waist: 1.12, hip: 1.28 },
      wear: [{ kind: 'shoes' }],
    },
  },
  {
    who: 'Slim',
    about: 'Tall slim woman in shoes only.',
    person: {
      name: 'Slim',
      body: { build: 'woman', height: 1.8, waist: 0.66, hip: 0.92 },
      wear: [{ kind: 'shoes' }],
    },
  },
  {
    who: 'Short',
    about: 'Short person in shoes only.',
    person: {
      name: 'Short',
      body: { build: 'person', height: 1.5 },
      wear: [{ kind: 'shoes' }],
    },
  },
  {
    who: 'Average',
    about: 'Average person barefoot with no other clothes.',
    person: {
      name: 'Average',
      wear: [],
    },
  },
]

export interface WearTrialOptions {
  /** What the `.wear.ts` file exports as `options`. */
  options?: WearOptions
  /** Without: `WEAR_TEST_PEOPLE`. */
  people?: readonly TestPerson[]
  /** `false`: only the usual options. */
  ends?: boolean
}

export interface WearTrialRun {
  who: string
  /** The option at one of its ends; none: all options as usual. */
  set?: { name: string; value: LookValues[string] }
  problems: WearProblem[]
  /** Milliseconds the program itself took. */
  time: number
  /** Vertex count of the garment part (0 when failed). */
  vertices: number
  pieces?: Piece[]
  figure?: Figure
}

export interface WearTrial {
  program: string
  runs: WearTrialRun[]
  fine: boolean
  text: string
}

const CHECK_POSES: readonly PoseName[] = ['stand', 'stride', 'sit', 'squat', 'arms-up']
/** How far below y = 0 a garment vertex may dip in a pose before flagging floor penetration (metres). */
const FLOOR_TOLERANCE = -0.02

function endsOf(option: WearOption): LookValues[string][] {
  const wordsOf = (one: unknown): unknown[] => (isRecord(one) && Array.isArray(one.enum) ? one.enum : [])
  if (!isRecord(option)) return []
  if (option.type === 'boolean') return [false, true]
  if (option.type !== 'string') return [option.minimum, option.maximum].filter(isOptionValue)
  const either: unknown = 'anyOf' in option ? option.anyOf : []
  return ('enum' in option ? wordsOf(option) : Array.isArray(either) ? wordsOf(either[0]) : []).filter(isOptionValue)
}

function checkPoses(figure: Figure, parts: readonly Part[], program: string): WearProblem[] {
  for (const poseName of CHECK_POSES) {
    const pose = POSES[poseName](figure)
    let lowest = Infinity
    for (const part of parts) {
      const verts = posed(figure, part, pose)
      for (let i = 0; i < verts.length; i += 3) {
        if (!Number.isFinite(verts[i]) || !Number.isFinite(verts[i + 1]) || !Number.isFinite(verts[i + 2])) {
          return [{ message: `in pose "${poseName}", ${program} has a non-finite vertex`, severity: 'error', path: [] }]
        }
        if (verts[i + 1]! < lowest) lowest = verts[i + 1]!
      }
    }
    if (lowest < FLOOR_TOLERANCE) {
      return [
        {
          message: `in pose "${poseName}", ${program} dips ${(Math.abs(lowest) * 100).toFixed(1)} cm below the floor: shorten its hem`,
          severity: 'error',
          path: [],
        },
      ]
    }
  }
  return []
}

const NAMED = 3
const some = (names: readonly string[]) =>
  names.length > NAMED + 1 ? `${names.slice(0, NAMED).join(', ')} and ${names.length - NAMED} more` : names.join(', ')

function textOf(program: string, runs: readonly WearTrialRun[], people: number): string {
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
      ? `${people} bodies`
      : `${people} bodies, ${runs.length} builds with every option at its ends`
  const sum = `${program}: ${ran}, ${bad ? `${bad} with something to fix` : 'nothing to fix'}; up to ${time} ms in the program and ${vertices} vertices`
  return [...wrong, sum].join('\n')
}

/**
 * Tries a `.wear.ts` garment program on diverse bodies at usual option values and at every option's ends, checking
 * pieces, geometry, vertex counts, and poses (`stand`, `stride`, `sit`, `squat`, `arms-up`).
 */
export async function tryWearProgram(
  program: WearProgram,
  model: Model,
  trialOptions: WearTrialOptions = {},
): Promise<WearTrial> {
  let progName = 'wear'
  try {
    const givenName = program.name
    if (typeof givenName === 'string' && givenName.trim()) progName = givenName
    const { options = {}, people = WEAR_TEST_PEOPLE, ends = true } = trialOptions
    const usual = usualValues(options)
    const sets: WearTrialRun['set'][] = [
      undefined,
      ...Object.keys(ends ? usual : {}).flatMap((name) =>
        endsOf(options[name]!)
          .filter((value) => value !== usual[name])
          .map((value) => ({ name, value })),
      ),
    ]
    const runs: WearTrialRun[] = []
    for (const set of sets) {
      for (const { who, person } of people) {
        let time = 0
        const timed: WearProgram = {
          name: progName,
          make: async (body, roll, given) => {
            const start = performance.now()
            try {
              // Fill option defaults for `make` without polluting `body.given` on the default run.
              return await program.make(body, roll, { ...usual, ...given })
            } finally {
              time = performance.now() - start
            }
          },
        }
        const result = await runWearProgram(timed, person, model, set ? { values: { [set.name]: set.value } } : {})
        const wrong =
          result.figure && result.parts?.length ? checkPoses(result.figure, result.parts, progName) : result.problems
        const vertices = result.parts ? result.parts.reduce((sum, p) => sum + p.positions.length / 3, 0) : 0
        runs.push({
          who,
          ...(set && { set }),
          problems: wrong,
          time,
          vertices,
          ...(result.figure && !wrong.length && { pieces: result.pieces }),
          ...(result.figure && !wrong.length && !set && { figure: result.figure }),
        })
      }
    }
    return {
      program: progName,
      runs,
      fine: runs.every(({ problems }) => !problems.length),
      text: textOf(progName, runs, people.length),
    }
  } catch (error) {
    const runs: WearTrialRun[] = [
      {
        who: 'setup',
        problems: [
          {
            message: `the garment program ${progName} failed: ${reasonOf(error)}`,
            severity: 'error',
            path: [],
          },
        ],
        time: 0,
        vertices: 0,
      },
    ]
    return {
      program: progName,
      runs,
      fine: false,
      text: textOf(progName, runs, 0),
    }
  }
}
