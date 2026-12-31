/** From a `.wear.ts` garment program and a person to a checked, built figure. */
import { buildFigureTracked, growBody, needsModel } from '../figure/build.js'
import type { Figure, Part } from '../figure/types.js'
import type { Model } from '../model/read.js'
import { nameOfWearProgram } from '../person/look.js'
import { type Problem, reasonOf } from '../person/problem.js'
import type { Color, CustomGarment, LookValues, Person, WearFile } from '../person/types.js'
import { wearOf } from '../person/usual.js'
import { MAX_WEAR_VERTICES, readPieces } from './check.js'
import { heardBodyOf, type WearProgram, wearRollOf } from './hear.js'
import type { Piece } from './piece.js'

/** What is wrong with what a garment program made, or that it failed: then with its line, if the error has one. */
export interface WearProblem extends Problem {
  /** The line in the program. */
  line?: number
}

/** A dressed figure with the custom garment's pieces and built part(s), or what is wrong. */
export type Dressed =
  | { figure: Figure; pieces: Piece[]; part: Part; parts: Part[]; problems: [] }
  | { figure?: undefined; pieces?: unknown; part?: undefined; parts?: undefined; problems: WearProblem[] }

export interface RunWearOptions {
  /** Options passed to the garment program. Without: those in the matching `person.wear` entry, or `{}`. */
  values?: LookValues
  /** Base color override for the garment entry. */
  color?: Color
  /** Fit override (0 to 1) for the garment entry. */
  fit?: number
  /** Extra resolved custom garments if `person.wear` names other `.wear.ts` files besides this one. */
  other?: Readonly<Record<string, WearProgram | readonly Piece[]>>
}

function lineOf(thrown: unknown): number | undefined {
  try {
    const { line } = Object(thrown) as { line?: unknown }
    return Number.isInteger(line) ? (line as number) : undefined
  } catch {
    return undefined
  }
}

const problem = (message: string): WearProblem => ({ message, severity: 'error', path: [] })

function failed(thrown: unknown, program: string): WearProblem {
  const line = lineOf(thrown)
  const where = line === undefined ? '' : ` in line ${line}`
  return {
    ...problem(`the garment program ${program} failed${where}: ${reasonOf(thrown)}`),
    ...(line !== undefined && { line }),
  }
}

/** Checks a built custom garment `Part` for non-finite numbers, invalid weights/indices, and collapsed triangles. */
export function checkBuiltPart(part: Part, program: string, skinningCount: number): WearProblem[] {
  const count = part.positions.length / 3
  if (count === 0 || part.index.length === 0) {
    return [problem(`the garment program ${program} produced no visible geometry: check its region bounds`)]
  }
  if (count > MAX_WEAR_VERTICES) {
    return [
      problem(
        `the garment program ${program} produced ${count.toLocaleString('en-US')} vertices (limit ${MAX_WEAR_VERTICES.toLocaleString('en-US')}): use fewer rings or pieces`,
      ),
    ]
  }
  if (!part.positions.every(Number.isFinite) || !part.normals.every(Number.isFinite)) {
    return [problem(`the garment program ${program} produced non-finite vertices or normals`)]
  }
  for (let v = 0; v < count; v++) {
    const sum = part.weights[v * 4]! + part.weights[v * 4 + 1]! + part.weights[v * 4 + 2]! + part.weights[v * 4 + 3]!
    if (sum !== 255) return [problem(`the garment program ${program} produced invalid skinning weights at vertex ${v}`)]
  }
  if (part.joints.some((j) => j >= skinningCount)) {
    return [problem(`the garment program ${program} references a skinning joint that does not exist`)]
  }
  if (part.index.some((i) => i >= count)) {
    return [problem(`the garment program ${program} has an out-of-range triangle index`)]
  }
  let degenerate = 0
  for (let t = 0; t < part.index.length; t += 3) {
    const a = part.index[t]! * 3
    const b = part.index[t + 1]! * 3
    const c = part.index[t + 2]! * 3
    const abx = part.positions[b]! - part.positions[a]!
    const aby = part.positions[b + 1]! - part.positions[a + 1]!
    const abz = part.positions[b + 2]! - part.positions[a + 2]!
    const acx = part.positions[c]! - part.positions[a]!
    const acy = part.positions[c + 1]! - part.positions[a + 1]!
    const acz = part.positions[c + 2]! - part.positions[a + 2]!
    const cx = aby * acz - abz * acy
    const cy = abz * acx - abx * acz
    const cz = abx * acy - aby * acx
    if (cx * cx + cy * cy + cz * cz <= 1e-18) degenerate++
  }
  if (degenerate > 0) {
    return [
      problem(
        `the garment program ${program} produced ${degenerate} collapsed zero-area triangle${degenerate === 1 ? '' : 's'}: ensure cut bounds and hang ring levels are strictly distinct`,
      ),
    ]
  }
  return []
}

/**
 * Runs a `.wear.ts` garment program on a person, validates and snapshots the returned `Piece[]`, builds the garment
 * onto the figure, and checks the resulting mesh for degenerate/non-finite geometry and limits. Never throws.
 */
export async function runWearProgram(
  program: WearProgram,
  person: Person,
  model: Model,
  options: RunWearOptions = {},
): Promise<Dressed> {
  // Never let a throwing getter on `program`, `person`, or `options` escape the never-throw contract.
  let name = 'wear'
  try {
    const givenName = program.name
    if (typeof givenName === 'string' && givenName.trim()) name = givenName

    if (!needsModel(person)) {
      const look = person?.look
      const label = typeof look === 'string' ? look : 'a custom figure program'
      return {
        problems: [
          problem(
            `garment program ${name} applies to natural bodies, not look: ${label}: remove look or set look: natural`,
          ),
        ],
      }
    }

    const existingWear = wearOf(person)
    // Prefer an exact `from` match before falling back to basename; reject ambiguous basenames.
    let matchIdx = existingWear.findIndex(
      (g): g is CustomGarment => g.kind === 'custom' && (g.from === name || g.from === `${name}.wear.ts`),
    )
    if (matchIdx < 0) {
      const byBase = existingWear.flatMap((g, i) =>
        g.kind === 'custom' && nameOfWearProgram(g.from) === name ? [i] : [],
      )
      if (byBase.length > 1) {
        const names = byBase.map((i) => (existingWear[i] as CustomGarment).from).join(', ')
        return {
          problems: [
            problem(
              `multiple custom garments share the basename "${name}" (${names}): name the program with the full path to disambiguate`,
            ),
          ],
        }
      }
      if (byBase.length === 1) matchIdx = byBase[0]!
    }
    const matched = matchIdx >= 0 ? (existingWear[matchIdx] as CustomGarment) : undefined
    const from: WearFile = matched?.from ?? ((name.endsWith('.wear.ts') ? name : `${name}.wear.ts`) as WearFile)
    const entry: CustomGarment = {
      kind: 'custom',
      from,
      ...(options.color !== undefined
        ? { color: options.color }
        : matched?.color !== undefined
          ? { color: matched.color }
          : {}),
      ...(options.fit !== undefined ? { fit: options.fit } : matched?.fit !== undefined ? { fit: matched.fit } : {}),
      values: { ...(matched?.values ?? {}), ...(options.values ?? {}) },
    }

    let facts: ReturnType<typeof growBody>['facts']
    try {
      facts = growBody(person, model).facts
    } catch (error) {
      return {
        problems: [problem(`the body can not be grown (${reasonOf(error)}): check the person with checkPerson first`)],
      }
    }

    const heard = heardBodyOf(facts, person, entry)
    const roll = wearRollOf(person, name)
    let raw: unknown
    try {
      raw = await program.make(heard, roll, { ...(entry.values ?? {}) })
    } catch (error) {
      return { problems: [failed(error, name)] }
    }
    if (raw === undefined || raw === null) {
      return {
        problems: [problem(`the garment program ${name} gave nothing: its function has to return Piece[]`)],
      }
    }
    // Snapshot validated Piece[] once so mutable getters cannot change values during build.
    const { pieces, problems: pieceProblems } = readPieces(raw)
    if (pieceProblems.length || !pieces) return { pieces: raw, problems: pieceProblems }

    const targetIndex = matchIdx >= 0 ? matchIdx : existingWear.length
    const nextWear = matchIdx >= 0 ? existingWear.map((g, i) => (i === matchIdx ? entry : g)) : [...existingWear, entry]
    const dressedPerson: Person = { ...person, wear: nextWear }

    let figure: Figure
    let wearParts: Map<number, Part[]>
    try {
      ;({ figure, wearParts } = buildFigureTracked(dressedPerson, model, {
        wear: { ...(options.other ?? {}), [from]: pieces },
      }))
    } catch (error) {
      return { pieces, problems: [problem(reasonOf(error))] }
    }
    // Identify the part(s) produced specifically for this custom garment entry (never matching built-in parts like `skin`).
    const builtParts = wearParts.get(targetIndex)
    if (!builtParts?.length) {
      return {
        pieces,
        problems: [
          problem(
            `the garment program ${name} produced no visible triangles on this body (check region bounds or layering)`,
          ),
        ],
      }
    }
    let totalVertices = 0
    for (const part of builtParts) {
      totalVertices += part.positions.length / 3
      const builtProblems = checkBuiltPart(part, name, figure.skeleton.skinning.length)
      if (builtProblems.length) return { pieces, problems: builtProblems }
    }
    if (totalVertices > MAX_WEAR_VERTICES) {
      return {
        pieces,
        problems: [
          problem(
            `the garment program ${name} produced ${totalVertices.toLocaleString('en-US')} vertices (limit ${MAX_WEAR_VERTICES.toLocaleString('en-US')}): use fewer rings or pieces`,
          ),
        ],
      }
    }
    return { figure, pieces, part: builtParts[0]!, parts: builtParts, problems: [] }
  } catch (error) {
    return { problems: [failed(error, name)] }
  }
}
