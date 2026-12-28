import { normal } from '../person/dice.js'
import type { Body, Face, Person } from '../person/types.js'
import { seedOf } from '../person/usual.js'
import { take, type Taker, takerOf } from './measure.js'
import { FACE_FIELDS, type FaceField, MEASURES, type MeasureName } from './names.js'
import { pointOf } from './points.js'
import { dataOf, type Model, type ModelData, modesOf, once } from './read.js'

export type Measures = Record<MeasureName, number>

/** How far a seed moves each mode from the most likely person, in deviations. */
const SPREAD = 0.6
/** A face with a seed is one of the people as they are: faces are what tells people apart. */
const FACE_SPREAD = 1
/** A given measure is met to this, in metres. */
const EXACT = 1e-6
const MOST_STEPS = 12

/**
 * What a build leans to, as shares of the average person's measures. From the US Army's survey ANSUR II (2012), the
 * means of women and men against the mean of both, **written down from memory**: look them up before anything is
 * promised on them. A lean is a wish: any measure that is given wins.
 */
const BUILDS: Record<'woman' | 'man', Measures> = {
  woman: {
    ...{ height: 0.9625, chest: 0.95, underbust: 0.89, waist: 0.93, hip: 1.01, neck: 0.905 },
    ...{ shoulders: 0.9375, upperArm: 0.92, thigh: 0.995, arm: 0.954, inseam: 0.956 },
  },
  man: {
    ...{ height: 1.0375, chest: 1.05, underbust: 1.09, waist: 1.07, hip: 0.99, neck: 1.095 },
    ...{ shoulders: 1.0625, upperArm: 1.08, thigh: 1.005, arm: 1.046, inseam: 1.044 },
  },
}
/** How far a wish may be missed at one deviation, as a share of the measure. */
const WISH = 0.025

/** What a build leans the face to, in deviations: men's faces are larger and wider at the jaw, their brows lower. */
const FACES: Record<'woman' | 'man', Partial<Record<FaceField, number>>> = {
  woman: {
    ...{ 'shape.width': -0.4, 'shape.length': -0.4, 'jaw.width': -0.6, 'jaw.height': -0.4, 'jaw.chin': -0.3 },
    ...{ 'nose.width': -0.4, 'nose.length': -0.3, 'brows.height': 0.4, 'mouth.full': 0.3, 'cheeks.full': 0.3 },
  },
  man: {
    ...{ 'shape.width': 0.4, 'shape.length': 0.4, 'jaw.width': 0.6, 'jaw.height': 0.4, 'jaw.chin': 0.3 },
    ...{ 'nose.width': 0.4, 'nose.length': 0.3, 'brows.height': -0.4, 'mouth.full': -0.3, 'cheeks.full': -0.3 },
  },
}
/** How far a lean of the face may be missed, in deviations. */
const FACE_WISH = 0.5

/** `a x = b` for a small symmetric `a`, by elimination with the largest pivot first. */
function solved(a: number[][], b: number[]): number[] {
  const n = b.length
  const m = a.map((row, i) => [...row, b[i]!])
  for (let c = 0; c < n; c++) {
    let best = c
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[best]![c]!)) best = r
    ;[m[c], m[best]] = [m[best]!, m[c]!]
    const pivot = m[c]![c]!
    for (let r = c + 1; r < n; r++) {
      const f = m[r]![c]! / pivot
      if (f !== 0) for (let k = c; k <= n; k++) m[r]![k]! -= f * m[c]![k]!
    }
  }
  const x = Array.from({ length: n }, () => 0)
  for (let r = n - 1; r >= 0; r--) {
    let sum = m[r]![n]!
    for (let k = r + 1; k < n; k++) sum -= m[r]![k]! * x[k]!
    x[r] = sum / m[r]![r]!
  }
  return x
}

/**
 * The amounts nearest to `q` that meet the rows: `q + Jᵀ (J Jᵀ + S)⁻¹ rest`. A row with a small `soft` is met, one
 * with a large one only leans.
 */
function nearest(q: Float64Array, rows: { gradient: Float64Array; rest: number; soft: number }[]): Float64Array {
  const out = Float64Array.from(q)
  if (!rows.length) return out
  const a = rows.map((r, i) =>
    rows.map((s, j) => {
      let sum = i === j ? r.soft * r.soft : 0
      for (let k = 0; k < q.length; k++) sum += r.gradient[k]! * s.gradient[k]!
      return sum
    }),
  )
  const x = solved(
    a,
    rows.map((r) => r.rest),
  )
  rows.forEach((r, i) => {
    for (let k = 0; k < q.length; k++) out[k]! += r.gradient[k]! * x[i]!
  })
  return out
}

interface BodyTools {
  modes: number[]
  takers: Record<MeasureName, Taker>
  /** The measures of the average person. */
  average: Measures
}

function bodyTools(model: ModelData): BodyTools {
  return once(model, 'body', () => {
    const modes = [...modesOf(model, 'bone'), ...modesOf(model, 'body')]
    const takers = {} as Record<MeasureName, Taker>
    const average = {} as Measures
    const none = new Float64Array(modes.length)
    for (const name of MEASURES) {
      takers[name] = takerOf(model, model.measures[name]!, modes)
      average[name] = take(takers[name], none).value
    }
    return { modes, takers, average }
  })
}

export interface BodySolution {
  /** Which modes of the model, and how much of each, in deviations. */
  modes: number[]
  amounts: Float64Array
  measures: Measures
  /** The largest amount: beyond 3 the body is far from the people the model knows. */
  largest: number
  /** How far the worst given measure is from what was asked, in metres. */
  misfit: number
  steps: number
}

interface Asked {
  name: MeasureName
  want: number
  soft: number
}

/** What a body asks of the solver: its measures to the letter, what its build leans to as wishes. */
function askedOf(body: Body, average: Measures): Asked[] {
  const lean = body.build && body.build !== 'person' ? BUILDS[body.build] : undefined
  return MEASURES.flatMap((name) => {
    const given = body[name]
    if (given !== undefined) return [{ name, want: given, soft: EXACT }]
    return lean ? [{ name, want: average[name] * lean[name], soft: WISH * average[name] }] : []
  })
}

/** The most likely body with the given measures: design §8. */
export function solveBody(model: ModelData, body: Body = {}, seed?: number): BodySolution {
  const { modes, takers, average } = bodyTools(model)
  const q = new Float64Array(modes.length)
  if (seed !== undefined) for (let i = 0; i < q.length; i++) q[i] = SPREAD * normal(seed, 'body', i)
  const asked = askedOf(body, average)
  let p: Float64Array = Float64Array.from(q)
  let steps = 0
  for (; steps < MOST_STEPS && asked.length; steps++) {
    const rows = asked.map(({ name, want, soft }) => {
      const { value, gradient } = take(takers[name], p)
      let rest = want - value
      for (let k = 0; k < p.length; k++) rest += gradient[k]! * (p[k]! - q[k]!)
      return { gradient, rest, soft }
    })
    const next = nearest(q, rows)
    let change = 0
    for (let k = 0; k < p.length; k++) change = Math.max(change, Math.abs(next[k]! - p[k]!))
    p = next
    if (change < 1e-4) break
  }
  const measures = {} as Measures
  for (const name of MEASURES) measures[name] = take(takers[name], p).value
  let misfit = 0
  for (const { name, want, soft } of asked) {
    if (soft === EXACT) misfit = Math.max(misfit, Math.abs(measures[name] - want))
  }
  return { modes, amounts: p, measures, largest: p.reduce((most, x) => Math.max(most, Math.abs(x)), 0), misfit, steps }
}

interface FaceTools {
  modes: number[]
  /** For each field: how it changes with each mode, in metres, and its deviation among people. */
  fields: Record<FaceField, { gradient: Float64Array; deviation: number }>
}

function faceTools(model: ModelData): FaceTools {
  return once(model, 'face', () => {
    const modes = [...modesOf(model, 'face'), ...modesOf(model, 'eyes')]
    const fields = {} as FaceTools['fields']
    for (const name of FACE_FIELDS) {
      const gradient = new Float64Array(modes.length)
      for (const [point, axis, share] of model.fields[name]!) {
        const { basis } = pointOf(model, model.points[point]!, modes)
        for (let k = 0; k < modes.length; k++) gradient[k]! += share * basis[k * 3 + axis]!
      }
      fields[name] = { gradient, deviation: Math.sqrt(gradient.reduce((sum, x) => sum + x * x, 0)) }
    }
    return { modes, fields }
  })
}

/** The fields of a face that are written, by their name in the model: `nose.width`. */
export function fieldsOf(face: Face = {}): Partial<Record<FaceField, number>> {
  const out: Partial<Record<FaceField, number>> = {}
  for (const name of FACE_FIELDS) {
    const [group, field] = name.split('.') as [keyof Face, string]
    const value = (face[group] as Record<string, unknown> | undefined)?.[field]
    if (typeof value === 'number') out[name] = value
  }
  return out
}

export interface FaceSolution {
  modes: number[]
  amounts: Float64Array
  /** Each field as it came out, in deviations. */
  fields: Record<FaceField, number>
  largest: number
}

/** The most likely face with the given fields; `plain` takes that share of all its features away. */
export function solveFace(
  model: ModelData,
  face: Face = {},
  options: { seed?: number; build?: Body['build']; plain?: number } = {},
): FaceSolution {
  const { modes, fields } = faceTools(model)
  const q = new Float64Array(modes.length)
  const { seed } = options
  if (seed !== undefined) for (let i = 0; i < q.length; i++) q[i] = FACE_SPREAD * normal(seed, 'face', i)
  const given = fieldsOf(face)
  const lean = options.build && options.build !== 'person' ? FACES[options.build] : {}
  const rows = FACE_FIELDS.flatMap((name) => {
    const want = given[name] ?? lean[name]
    if (want === undefined) return []
    const { gradient, deviation } = fields[name]
    let rest = want * deviation
    for (let k = 0; k < q.length; k++) rest -= gradient[k]! * q[k]!
    return [{ gradient, rest, soft: (given[name] === undefined ? FACE_WISH : 1e-3) * deviation }]
  })
  const amounts = nearest(q, rows)
  const keep = 1 - Math.min(1, Math.max(0, options.plain ?? 0))
  for (let k = 0; k < amounts.length; k++) amounts[k]! *= keep
  const out = {} as Record<FaceField, number>
  for (const name of FACE_FIELDS) {
    const { gradient, deviation } = fields[name]
    let value = 0
    for (let k = 0; k < amounts.length; k++) value += gradient[k]! * amounts[k]!
    out[name] = value / deviation
  }
  return { modes, amounts, fields: out, largest: amounts.reduce((most, x) => Math.max(most, Math.abs(x)), 0) }
}

/** Body and face of a person, as amounts of every mode of the model. */
export function solvePerson(
  model: ModelData,
  person: Person,
): { amounts: Float64Array; body: BodySolution; face: FaceSolution } {
  const body = solveBody(model, person.body, seedOf(person, 'body'))
  const face = solveFace(model, person.face, {
    seed: seedOf(person, 'face'),
    build: person.body?.build,
    plain: person.style?.plain,
  })
  const amounts = new Float64Array(model.modeNames.length)
  body.modes.forEach((mode, k) => (amounts[mode] = body.amounts[k]!))
  face.modes.forEach((mode, k) => (amounts[mode] = face.amounts[k]!))
  return { amounts, body, face }
}

/** What a person's body and face come out as: every measure in metres, every field of the face in deviations. */
export function grownOf(model: Model, person: Person): { body: Measures; face: Record<FaceField, number> } {
  const { body, face } = solvePerson(dataOf(model), person)
  return { body: body.measures, face: face.fields }
}
