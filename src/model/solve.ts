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
 * The flesh of a build, in deviations of the model's modes. GNM has no labels for the sexes, but pictures of each mode
 * show which ones tell them apart: `body_01` goes from a flat chest and narrow hips to breasts and a wide pelvis,
 * `body_04` from a straight trunk to a waist over wide hips, `body_05` to firmer limbs and chest. `body_01` brings
 * weight with the breasts, which `body_00` (lean to heavy) takes off again. Girths cannot say any of this: a tape
 * around a bust and one around a broad ribcage read the same. The numbers were chosen by eye.
 */
const FLESH: Record<'woman' | 'man', Record<string, number>> = {
  woman: { body_00: -0.8, body_01: 1.3, body_04: 0.8 },
  man: { body_01: -2.2, body_04: -0.6, body_05: 0.6 },
}
/**
 * The frame of a build, as shares of the average person's measures. From the US Army's survey ANSUR II (2012), the
 * means of women and men against the mean of both, **written down from memory**: look them up before anything is
 * promised on them.
 */
const FRAMES: Record<'woman' | 'man', Partial<Measures>> = {
  woman: { height: 0.9625, shoulders: 0.9375, arm: 0.954, inseam: 0.956 },
  man: { height: 1.0375, shoulders: 1.0625, arm: 1.046, inseam: 1.044 },
}
/** How far the frame may be missed at one deviation of the bones, as a share of the measure. */
const WISH = 0.025

/** What a build leans the face to, in deviations: men's faces are larger and wider at the jaw, their brows lower. */
const FACES: Record<'woman' | 'man', Partial<Record<FaceField, number>>> = {
  woman: {
    ...{ 'shape.width': -0.65, 'shape.length': -0.55, 'jaw.width': -0.9, 'jaw.height': -0.6, 'jaw.chin': -0.45 },
    ...{ 'nose.width': -0.55, 'nose.length': -0.45, 'brows.height': 0.55, 'mouth.full': 0.45, 'cheeks.full': 0.45 },
  },
  man: {
    ...{ 'shape.width': 0.65, 'shape.length': 0.55, 'jaw.width': 0.9, 'jaw.height': 0.6, 'jaw.chin': 0.45 },
    ...{ 'nose.width': 0.55, 'nose.length': 0.45, 'brows.height': -0.55, 'mouth.full': -0.45, 'cheeks.full': -0.45 },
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
  /** Where each build stands among the model's people: the amounts of its most likely body. */
  places: Record<'woman' | 'man' | 'person', Float64Array>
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
    // The body with a build's flesh whose bones give it its frame: from there every woman or man is looked for.
    const bones = modes.map((mode) => model.modeNames[mode]!.startsWith('bone_'))
    const place = (build: 'woman' | 'man') => {
      const flesh = Float64Array.from(modes, (mode) => FLESH[build][model.modeNames[mode]!] ?? 0)
      const frame = MEASURES.flatMap((name) => {
        const share = FRAMES[build][name]
        return share === undefined ? [] : [{ name, want: average[name] * share, soft: WISH * average[name] }]
      })
      return met(takers, flesh, frame, bones).amounts
    }
    return { modes, takers, average, places: { woman: place('woman'), man: place('man'), person: none } }
  })
}

export interface BodySolution {
  /** Which modes of the model, and how much of each, in deviations. */
  modes: number[]
  amounts: Float64Array
  /** Where its build stands: the amounts of the most likely woman, man or person. */
  place: Float64Array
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
  /** How far it may be missed at one deviation, in metres; without, it is met. */
  soft?: number
}

/** The amounts nearest to `q` that have the measures asked for; with `free`, only those modes may differ from `q`. */
function met(
  takers: Record<MeasureName, Taker>,
  q: Float64Array,
  asked: Asked[],
  free?: boolean[],
): { amounts: Float64Array; steps: number } {
  let p: Float64Array = Float64Array.from(q)
  let steps = 0
  for (; steps < MOST_STEPS && asked.length; steps++) {
    const rows = asked.map(({ name, want, soft = EXACT }) => {
      const { value, gradient } = take(takers[name], p)
      if (free) for (let k = 0; k < p.length; k++) if (!free[k]) gradient[k] = 0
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
  return { amounts: p, steps }
}

/**
 * The most likely body of its build with the given measures: the nearest to where the build stands, or to where a
 * seed has moved it from there. Design §8.
 */
export function solveBody(model: ModelData, body: Body = {}, seed?: number): BodySolution {
  const { modes, takers, places } = bodyTools(model)
  const place = places[body.build ?? 'person']
  const q = Float64Array.from(place)
  if (seed !== undefined) for (let i = 0; i < q.length; i++) q[i]! += SPREAD * normal(seed, 'body', i)
  const asked = MEASURES.flatMap((name) => (body[name] === undefined ? [] : [{ name, want: body[name] }]))
  const { amounts, steps } = met(takers, q, asked)
  const measures = {} as Measures
  for (const name of MEASURES) measures[name] = take(takers[name], amounts).value
  const misfit = asked.reduce((most, { name, want }) => Math.max(most, Math.abs(measures[name] - want)), 0)
  const largest = amounts.reduce((most, x) => Math.max(most, Math.abs(x)), 0)
  return { modes, amounts, place, measures, largest, misfit, steps }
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
