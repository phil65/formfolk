import type { Problem } from '../person/problem.js'
import { MEASURES as RANGES } from '../person/shapes.js'
import type { Body, Face, Person } from '../person/types.js'
import { FACE_FIELDS, type FaceField, MEASURES, type MeasureName } from './names.js'
import { dataOf, type Model, type ModelData } from './read.js'
import { fieldsOf, solveBody, solveFace } from './solve.js'

/**
 * How far the nearest body with some measures is from where its build stands (the average person, woman or man), in
 * deviations. For one measure this is how
 * many of its own deviations it is away. Every further measure adds to the distance of ordinary people too, so it
 * counts for less: four more measures double what is allowed. A single mode of the model beyond that counts as well.
 */
function farness(amounts: Float64Array, written: number, place?: Float64Array): number {
  let sum = 0
  let largest = 0
  amounts.forEach((amount, i) => {
    const away = amount - (place?.[i] ?? 0)
    sum += away * away
    largest = Math.max(largest, Math.abs(away))
  })
  return Math.max(largest, Math.sqrt(sum / (1 + Math.max(0, written - 1) / 4)))
}

/** Beyond this a body is far from the people the model knows: 2.04 m, or a waist of 55 cm at 2.05 m. */
const FAR = 3.5
/** A face holds together further out: each field alone may be 3, and ten of them 2. */
const FAR_FACE = 4.5
/** What is proposed instead is this much nearer than the limit. */
const INSIDE = 0.3
const HALVINGS = 7

/**
 * Of what is written, the one thing that, left out, brings the person nearest, and its value nearest to the written
 * one that the model knows: between the written value and what the rest lets expect. `alone` is false when the rest
 * is far too: then leaving it out is the first step.
 */
function nearer<Name extends string>(
  written: Record<Name, number>,
  solve: (given: Partial<Record<Name, number>>) => { far: number; values: Record<Name, number> },
  near: number,
): { name: Name; instead: number; alone: boolean } {
  const names = Object.keys(written) as Name[]
  const without = names
    .map((name) => {
      const { [name]: _, ...others } = written
      const { far, values } = solve(others as Partial<Record<Name, number>>)
      return { name, far, expected: values[name] }
    })
    .sort((a, b) => a.far - b.far)[0]!
  const { name, expected } = without
  if (without.far > near) return { name, instead: expected, alone: false }
  let out = 0
  let within = 1
  const at = (share: number) => written[name] + share * (expected - written[name])
  for (let i = 0; i < HALVINGS; i++) {
    const half = (out + within) / 2
    const given = { ...written, [name]: at(half) }
    if (solve(given).far > near) out = half
    else within = half
  }
  return { name, instead: at(within), alone: true }
}

/** `value` on a grid of `step`, on the side of `towards`. */
function rounded(value: number, towards: number, step: number): number {
  const steps = towards > value ? Math.ceil(value / step - 1e-6) : Math.floor(value / step + 1e-6)
  return Math.round(steps * step * 1000) / 1000
}

const warning = (kind: 'measure' | 'face', message: string, path: string[]): Problem => ({
  message,
  severity: 'warning',
  kind,
  path,
  field: path[path.length - 1]!,
})

const tenth = (n: number) => Math.round(n * 10) / 10

/** What to write instead of a value: one the model knows, or nothing when the rest is far as well. */
function advice(name: string, written: number, instead: number, alone: boolean, step: number): string {
  const more = instead > written
  if (alone) return `try ${rounded(instead, more ? Infinity : -Infinity, step)} or ${more ? 'more' : 'less'}`
  return `leave ${name} out (it would be ${Math.round(instead / step) * step === 0 ? 0 : rounded(instead, instead, step)}), then check again`
}

function measureProblems(model: ModelData, body: Body): Problem[] {
  const written = Object.fromEntries(
    MEASURES.flatMap((name) => (body[name] === undefined ? [] : [[name, body[name]]])),
  ) as Record<MeasureName, number>
  const names = Object.keys(written) as MeasureName[]
  if (!names.length) return []
  const solve = (given: Partial<Record<MeasureName, number>>) => {
    const { amounts, place, measures } = solveBody(model, { ...given, ...(body.build && { build: body.build }) })
    return { far: farness(amounts, Object.keys(given).length, place), values: measures }
  }
  const whole = solveBody(model, body)
  if (whole.misfit > 1e-3) {
    const name = names.sort(
      (a, b) => Math.abs(whole.measures[b] - written[b]) - Math.abs(whole.measures[a] - written[a]),
    )[0]!
    const comes = Math.round(whole.measures[name] * 100) / 100
    return [
      warning(
        'measure',
        `body.${name} ${written[name]} cannot be met together with the other measures, it comes out as ${comes}: ` +
          `write that, or leave ${name} out`,
        ['body', name],
      ),
    ]
  }
  const far = farness(whole.amounts, names.length, whole.place)
  if (far <= FAR) return []
  const { name, instead, alone } = nearer(written, solve, FAR - INSIDE)
  // That the model knows adults only, the check says itself.
  if (name === 'height' && written.height < RANGES.height.adult[0]) return []
  const others = names.filter((other) => other !== name)
  const said =
    others.length > 2 ? 'the other measures' : others.map((other) => `${other} ${written[other]}`).join(' and ')
  const message =
    `body.${name} ${written[name]}${said && ` with ${said}`} is far from the people the model knows ` +
    `(${tenth(far)} deviations): ${advice(name, written[name], instead, alone, 0.01)}`
  return [warning('measure', message, ['body', name])]
}

function faceProblems(model: ModelData, face: Face, build: Body['build']): Problem[] {
  const written = fieldsOf(face) as Record<FaceField, number>
  const names = FACE_FIELDS.filter((name) => written[name] !== undefined)
  if (!names.length) return []
  const solve = (given: Partial<Record<FaceField, number>>) => {
    const fields: Record<string, Record<string, number>> = {}
    for (const [name, value] of Object.entries(given)) {
      const [group, field] = name.split('.') as [string, string]
      fields[group] = { ...fields[group], [field]: value }
    }
    const { amounts, fields: values } = solveFace(model, fields as Face, { build })
    return { far: farness(amounts, Object.keys(given).length), values }
  }
  const { far } = solve(written)
  if (far <= FAR_FACE) return []
  const { name, instead, alone } = nearer(written, solve, FAR_FACE - INSIDE)
  const others = names.filter((other) => other !== name)
  const said =
    others.length > 2 ? 'the other fields' : others.map((other) => `${other} ${written[other]}`).join(' and ')
  const message =
    `face.${name} ${written[name]}${said && ` with ${said}`} is far from the faces the model knows ` +
    `(${tenth(far)} deviations): ${advice(name, written[name], instead, alone, 0.1)}`
  return [warning('face', message, ['face', ...name.split('.')])]
}

/**
 * What only the body model can say about a person, for `checkPerson(given, { judge: judge(model) })`: measures that
 * no body it knows has together, a face far from the faces it knows. Each warning is about one field that is written
 * and says what to write instead. `checkPerson` does not ask it about a puppet, so it may be handed in for everybody.
 */
export function judge(model: Model): (person: Person) => Problem[] {
  const data = dataOf(model)
  return (person) => [
    ...measureProblems(data, person.body ?? {}),
    ...faceProblems(data, person.face ?? {}, person.body?.build),
  ]
}
