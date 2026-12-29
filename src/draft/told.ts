/** What a program that makes data gets wrong all over the place, said once. */
import { nameOf, type Problem } from '../person/problem.js'
import { keysOf } from '../person/shapes.js'

type Path = Problem['path']
/** So many places are named, and as often may the same be said before it becomes one line. */
const NAMED = 3

/** Names, `_l` and `_r` of one in one word. */
export const asked = (names: readonly string[]): string => {
  const other = (name: string) => name.replace(/_l$/, '_r')
  return names
    .filter((name) => !(name.endsWith('_r') && names.includes(name.replace(/_r$/, '_l'))))
    .map((name) => (name.endsWith('_l') && names.includes(other(name)) ? `${name}/_r` : name))
    .join(', ')
}

const places = (paths: readonly Path[]) =>
  paths.slice(0, NAMED).map(nameOf).join(', ') + (paths.length > NAMED ? ', …' : '')

/** So many values a draft may have: far more than 50,000 vertices need. */
const MOST_VALUES = 250_000
/** Nothing in a draft is in as many others. What is, is refused where it begins. */
const DEEPEST = 16

/**
 * A look at every value before any is checked, one that ends with whatever it is given: a list without an end, data that
 * holds itself. `numbers`: those that are none. `endless`: where there were too many values.
 */
export function lookedThrough(given: unknown): { numbers?: Problem; endless?: Problem } {
  const found: { path: Path; value: number }[] = []
  let left = MOST_VALUES
  let last: Path | undefined
  const walk = (value: unknown, path: Path): void => {
    if (left-- <= 0) last ??= path
    if (typeof value === 'number' && !Number.isFinite(value)) found.push({ path, value })
    if (typeof value !== 'object' || value === null || path.length >= DEEPEST) return
    for (const key of keysOf(value)) {
      if (last) return
      walk((value as Record<string | number, unknown>)[key], [...path, key])
    }
  }
  walk(given, [])
  if (last) {
    const message = `the draft has more than ${MOST_VALUES.toLocaleString('en-US')} values, and a figure needs a few thousand: a list in it has no end, or something holds itself; it was too much at ${nameOf(last)}`
    return { endless: { message, severity: 'error', path: last } }
  }
  const numbers = noNumbers(found)
  return numbers ? { numbers } : {}
}

/** Numbers that are none: one problem at the first of them. */
function noNumbers(found: readonly { path: Path; value: number }[]): Problem | undefined {
  const [first] = found
  if (!first) return undefined
  const { path, value } = first
  const why = Number.isNaN(value)
    ? 'a sum with something that is not there (undefined) gives NaN: look at what goes into the first of them'
    : 'something was divided by 0: look at what goes into the first of them'
  const where =
    found.length === 1
      ? `${nameOf(path)} is ${value}`
      : `${found.length} numbers are ${value}: ${places(found.map((one) => one.path))}`
  const field = path.findLast((key) => typeof key === 'string')
  return { message: `${where}; ${why}`, severity: 'error', path, ...(field !== undefined && { field: `${field}` }) }
}

/** The same mistake in more places than are worth a line each: one line, with how many and the first of them. */
export function grouped(problems: Problem[]): Problem[] {
  const groups = new Map<string, Problem[]>()
  for (const problem of problems) {
    const { path, message } = problem
    // The same words but for the place and the value.
    const same = message
      .replaceAll(nameOf(path), '')
      .replace(/\[\d+\]/g, '[]')
      .replace(/, got .*$/, '')
    const key = `${path.map((step) => (typeof step === 'number' ? '#' : step)).join('.')} ${same}`
    const group = groups.get(key)
    if (group) group.push(problem)
    else groups.set(key, [problem])
  }
  return [...groups.values()].flatMap((group) => {
    if (group.length <= NAMED) return group
    const [first, ...more] = group as [Problem, ...Problem[]]
    const others = places(more.map(({ path }) => path))
    return [{ ...first, message: `${first.message} (and the same in ${more.length} more places: ${others})` }]
  })
}
