/** What a program that makes data gets wrong all over the place, said once. */
import { nameOf, type Problem } from '../person/problem.js'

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

/** Numbers that are none, anywhere in some data: one problem at the first of them. */
export function noNumbers(given: unknown): Problem | undefined {
  const found: { path: Path; value: number }[] = []
  const seen = new Set<unknown>()
  const walk = (value: unknown, path: Path): void => {
    if (typeof value === 'number' && !Number.isFinite(value)) found.push({ path, value })
    if (typeof value !== 'object' || value === null || seen.has(value)) return
    seen.add(value)
    for (const [key, one] of Object.entries(value)) walk(one, [...path, Array.isArray(value) ? Number(key) : key])
  }
  walk(given, [])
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
    groups.set(key, [...(groups.get(key) ?? []), problem])
  }
  return [...groups.values()].flatMap((group) => {
    if (group.length <= NAMED) return group
    const [first, ...more] = group as [Problem, ...Problem[]]
    const others = places(more.map(({ path }) => path))
    return [{ ...first, message: `${first.message} (and the same in ${more.length} more places: ${others})` }]
  })
}
