/** What is wrong with a person's text, with the field and what to write instead. */
import { puppetNotes } from '../puppet/notes.js'
import { nearest } from './find.js'
import { nameOf, type Problem, type WarningKind } from './problem.js'
import {
  type Field,
  fileMistake,
  GARMENT_KINDS,
  got,
  type Group,
  INSTEAD,
  isGroup,
  isOptionName,
  isOptionValue,
  isRecord,
  KIND_WORDS,
  known,
  LATER,
  LOOK_FIELDS,
  LOOKS,
  MEASURE_NAMES,
  MEASURES,
  MOST_WEAR,
  ONLY,
  PERSON,
  type Shape,
  type Sort,
  sortOf,
  USUAL,
  WEAR,
  wearFileMistake,
  WEAR_INSTEAD,
} from './shapes.js'
import { programOf } from './look.js'
import type { CustomGarment, Garment, GarmentKind, Person } from './types.js'

export interface CheckOptions {
  /**
   * What only the body model can say: measures that no body has together, a face far from the people it knows. Asked
   * for a text without errors; its answer replaces the plain ranges of the measures. Not asked for a puppet
   * (`look: puppet`) or for who is drawn by a program: they do not grow from that body. A host may hand it in for everybody.
   */
  judge?: (person: Person) => Problem[]
}

type Path = Problem['path']
type Fields = Record<string, unknown>

const error = (message: string, path: Path, field?: string): Problem => ({
  message,
  severity: 'error',
  path,
  ...(field !== undefined && { field }),
})
const warning = (kind: WarningKind, message: string, path: Path): Problem => {
  const last = path.at(-1)
  return { message, severity: 'warning', kind, path, ...(typeof last === 'string' && { field: last }) }
}

const plain = (word: string) => word.toLowerCase().replace(/[\s_-]/g, '')
const joined = (parts: readonly string[], word = 'or') =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${word} ${parts.at(-1)}`
/** A value as somebody would write it into a group. */
const inFile = (value: unknown) => (typeof value === 'string' && !value.startsWith('#') ? value : got(value))

// ── Where a field is known ──────────────────────────────────────────────────

const SORT_WORDS: Record<Sort, string> = {
  top: 'a shirt, sweater, jacket or coat in wear',
  bottom: 'trousers or a skirt in wear',
  dress: 'a dress in wear',
  shoes: 'shoes, boots or sandals in wear',
  custom: 'a custom garment in wear',
}

/** Every field by its name, with the places that have one. */
function placesOf(): Map<string, string[]> {
  const places = new Map<string, string[]>()
  const add = (field: string, place: string) => places.set(field, [...(places.get(field) ?? []), place])
  const walk = (shape: Shape, place: string) => {
    for (const [key, entry] of Object.entries(shape)) {
      if (place) add(key, place)
      if (isGroup(entry)) walk(entry.fields, place ? `${place}.${key}` : key)
    }
  }
  walk(PERSON, '')
  for (const [sort, shape] of Object.entries(WEAR)) {
    for (const key of Object.keys(shape)) if (key !== 'kind') add(key, SORT_WORDS[sort as Sort])
  }
  // The nearest first: `skin` before `face.mouth`.
  for (const list of places.values()) list.sort((a, b) => a.split('.').length - b.split('.').length)
  return places
}
const PLACES = placesOf()
/** So many of them are named. */
const MOST_PLACES = 3

/** A field nobody knows there: what it may have been meant to be. */
function unknownField(key: string, fields: Shape, path: Path, instead: Record<string, string>): Problem {
  const here = nameOf(path)
  const own = here ? `${here}: ` : ''
  const word = plain(key)
  const say = (message: string) => error(`${own}${message}`, [...path, key], key)
  if (Object.hasOwn(LATER, word)) return say(`"${key}" is not there yet: ${LATER[word]}. Leave it out`)
  if (Object.hasOwn(instead, word)) return say(`no field is called "${key}": ${instead[word]}`)
  const like = nearest(key, Object.keys(fields))
  if (like) return say(`no field is called "${key}"; did you mean "${like}"?`)
  const there = `there ${Object.keys(fields).length === 1 ? 'is' : 'are'} ${Object.keys(fields).join(', ')}`
  const elsewhere = (PLACES.get(key) ?? []).filter((place) => place !== here)
  if (elsewhere.length) {
    const places =
      elsewhere.length > MOST_PLACES ? `${elsewhere.slice(0, MOST_PLACES).join(', ')} and more` : joined(elsewhere)
    return say(`no field is called "${key}" here, it is a field of ${places}; ${there}`)
  }
  return say(`no field is called "${key}"; ${there}`)
}

// ── Fields and groups ───────────────────────────────────────────────────────

function valueErrors(value: unknown, { must }: Field, path: Path): Problem[] {
  const what = must(value)
  if (!what) return []
  const name = nameOf(path)
  return [error(must.mistake?.(name, value) ?? `${name} must be ${what}, got ${got(value)}`, path, `${path.at(-1)}`)]
}

function groupErrors(value: unknown, group: Group, path: Path): Problem[] {
  // Other words for a measure are known for the body only: elsewhere `size` is a field.
  if (isRecord(value)) return fieldErrors(value, group.fields, path, path[0] === 'body' ? INSTEAD : {}, group.needed)
  const name = nameOf(path)
  const field = `${path.at(-1)}`
  if (value === null)
    return [error(`${name} is empty: give it fields like ${group.like}, or leave it out`, path, field)]
  const short = group.short && (group.fields[group.short] as Field)
  if (short && !short.must(value))
    return [error(`${name} has fields of its own: write ${name}: { ${group.short}: ${inFile(value)} }`, path, field)]
  if (name === 'style' && LOOKS.includes(value as never))
    return [
      error(`style has fields of its own like ${group.like}: for a ${value} person write look: ${value}`, path, field),
    ]
  return [error(`${name} must be fields of its own like ${group.like}, got ${got(value)}`, path, field)]
}

function fieldErrors(
  item: Fields,
  fields: Shape,
  path: Path,
  instead: Record<string, string>,
  needed: readonly string[] = [],
): Problem[] {
  const unknown = Object.keys(item)
    .filter((key) => !Object.hasOwn(fields, key))
    .map((key) => unknownField(key, fields, path, instead))
  const wrong = Object.entries(fields).flatMap(([key, entry]): Problem[] => {
    const value = item[key]
    if (value === undefined) {
      if (!needed.includes(key) || isGroup(entry)) return []
      return [error(`${nameOf(path)} needs a ${key}: ${entry.must(undefined)}`, path, key)]
    }
    return isGroup(entry) ? groupErrors(value, entry, [...path, key]) : valueErrors(value, entry, [...path, key])
  })
  return [...unknown, ...wrong]
}

// ── What is worn ────────────────────────────────────────────────────────────

const A: Record<GarmentKind | 'custom', string> = {
  ...{ shirt: 'a shirt', sweater: 'a sweater', jacket: 'a jacket', coat: 'a coat' },
  ...{ trousers: 'trousers', skirt: 'a skirt', dress: 'a dress' },
  ...{ shoes: 'shoes', boots: 'boots', sandals: 'sandals', custom: 'a custom garment' },
}
const ALL_KINDS = [...GARMENT_KINDS, 'custom'] as const
const KINDS = ALL_KINDS.map((kind) => `"${kind}"`).join(', ')

/** A kind nobody knows: a word for one, one that comes later, or a typing error. */
function kindError(kind: unknown, path: Path): Problem {
  const name = nameOf(path)
  const at = [...path, 'kind']
  if (typeof kind !== 'string') return error(`${name}.kind must be one of ${KINDS}, got ${got(kind)}`, at, 'kind')
  if (kind.endsWith('.wear.ts'))
    return error(
      `${name}: a garment program is written with kind: custom and from: write { kind: custom, from: ${inFile(kind)} }`,
      at,
      'kind',
    )
  const word = plain(kind)
  if (Object.hasOwn(KIND_WORDS, word))
    return error(`${name}: there is no kind "${kind}"; write kind: ${KIND_WORDS[word]}`, at, 'kind')
  if (Object.hasOwn(LATER, word))
    return error(`${name}: "${kind}" is not there yet: ${LATER[word]}. Leave it out`, at, 'kind')
  const like = nearest(kind, ALL_KINDS)
  const hint = like ? `did you mean "${like}"? There are` : 'there are'
  return error(`${name}: there is no kind "${kind}"; ${hint} ${KINDS}`, at, 'kind')
}

function optionValueErrors(values: unknown, path: Path, sample: string): Problem[] {
  if (values === undefined) return []
  const name = nameOf(path)
  if (!isRecord(values) || Object.keys(values).length > MOST_VALUES) {
    return [
      error(
        `${name} must be up to ${MOST_VALUES} options of the program by their names like ${sample}, got ${got(values)}`,
        path,
        'values',
      ),
    ]
  }
  return Object.entries(values)
    .filter(([key, value]) => !isOptionName(key) || !isOptionValue(value))
    .map(([key, value]) =>
      error(
        !isOptionName(key)
          ? `${name}.${key}: every object has something of that name, so no option is called that; leave it out`
          : value === null
            ? `${name}.${key} is empty: in YAML a # starts a comment, write a color in quotes`
            : `${name}.${key} must be a text, a number, true or false, got ${got(value)}`,
        [...path, key],
        key,
      ),
    )
}

function customGarmentErrors(item: Fields, path: Path): Problem[] {
  const name = nameOf(path)
  const allowed = Object.keys(WEAR.custom)
  const unknown = Object.keys(item)
    .filter((key) => !allowed.includes(key))
    .map((key) => {
      const near = nearest(key, allowed)
      const instead = near
        ? `did you mean "${near}"?`
        : `what the program is told goes into values: write { kind: custom, from: …, values: { ${key}: ${inFile(item[key])} } }`
      return error(`${name}: no field is called "${key}"; ${instead}`, [...path, key], key)
    })
  const from =
    item.from === undefined
      ? [
          error(
            `${name} needs from, the file of a garment program: write { kind: custom, from: cape.wear.ts }`,
            path,
            'from',
          ),
        ]
      : (() => {
          const bad = wearFileMistake(`${name}.from`, item.from)
          return bad ? [error(bad, [...path, 'from'], 'from')] : []
        })()
  const colorErr = item.color === undefined ? [] : valueErrors(item.color, WEAR.custom.color, [...path, 'color'])
  const fitErr = item.fit === undefined ? [] : valueErrors(item.fit, WEAR.custom.fit, [...path, 'fit'])
  const valErr = optionValueErrors(item.values, [...path, 'values'], '{ length: 0.8 }')
  return [...unknown, ...from, ...colorErr, ...fitErr, ...valErr]
}

function garmentErrors(item: unknown, path: Path): Problem[] {
  const name = nameOf(path)
  if (!isRecord(item)) {
    const kind = typeof item === 'string' ? (known(KIND_WORDS, plain(item)) ?? nearest(item, GARMENT_KINDS)) : undefined
    if (kind) return [error(`${name} has fields of its own: write { kind: ${kind} }`, path)]
    if (typeof item === 'string' && item.endsWith('.wear.ts'))
      return [error(`${name} has fields of its own: write { kind: custom, from: ${inFile(item)} }`, path)]
    return [error(`${name} must be a garment like { kind: shirt, color: "#c8553d" }, got ${got(item)}`, path)]
  }
  if (item.kind === undefined) {
    if (item.from !== undefined)
      return [
        error(
          `${name}: a garment program needs kind: custom: write { kind: custom, from: ${inFile(item.from)} }`,
          path,
          'kind',
        ),
      ]
    return [error(`${name} needs a kind: one of ${KINDS}`, path, 'kind')]
  }
  if (item.kind === 'custom') return customGarmentErrors(item, path)
  const sort = sortOf(item.kind)
  if (!sort) return [kindError(item.kind, path)]
  const kind = item.kind as GarmentKind
  const only = Object.entries(ONLY).filter(([key, { kinds }]) => item[key] !== undefined && !kinds.includes(kind))
  const rest = Object.fromEntries(Object.entries(item).filter(([key]) => !only.some(([name]) => name === key)))
  return [
    ...only.map(([key, { say }]) =>
      error(`${name}.${key}: ${say}, this is ${A[kind]}; leave it out`, [...path, key], key),
    ),
    ...fieldErrors(rest, WEAR[sort], path, WEAR_INSTEAD),
  ]
}

/** Layer rank for upper-body garments, from inside out. */
const LAYER_RANK: Partial<Record<GarmentKind, number>> = {
  shirt: 0,
  dress: 1,
  sweater: 2,
  jacket: 3,
  coat: 4,
}

/** Two of a kind, two for the legs or the feet, and tops in the wrong order. */
function orderErrors(wear: Garment[]): Problem[] {
  const at = (i: number) => `wear[${i}]`
  const twice = wear.flatMap((item, i): Problem[] => {
    if (item.kind === 'custom') {
      const first = wear.findIndex((other) => other.kind === 'custom' && other.from === item.from)
      return first === i
        ? []
        : [error(`wear has ${item.from} twice (${at(first)} and ${at(i)}): remove one`, ['wear', i])]
    }
    const first = wear.findIndex((other) => other.kind === item.kind)
    return first === i
      ? []
      : [error(`wear has ${A[item.kind]} twice (${at(first)} and ${at(i)}): remove one`, ['wear', i])]
  })
  const rivals = (['bottom', 'shoes'] as const).flatMap((sort): Problem[] => {
    const found = wear.flatMap(({ kind }, i) => (sortOf(kind) === sort ? [{ kind, i }] : []))
    const [first, second] = found.filter(({ kind }, n) => found.findIndex((one) => one.kind === kind) === n)
    if (!first || !second) return []
    const what = sort === 'bottom' ? 'on the legs' : 'on the feet'
    return [
      error(
        `wear has ${A[first.kind]} and ${A[second.kind]} (${at(first.i)} and ${at(second.i)}), but only one thing goes ${what}: remove one`,
        ['wear', second.i],
      ),
    ]
  })
  // A dress and a skirt both hang over the legs as free cloth.
  const dressIdx = wear.findIndex(({ kind }) => kind === 'dress')
  const skirtIdx = wear.findIndex(({ kind }) => kind === 'skirt')
  const dressSkirt =
    dressIdx >= 0 && skirtIdx >= 0
      ? [
          error(
            `wear has a dress and a skirt (${at(dressIdx)} and ${at(skirtIdx)}), but only one skirt or dress goes on the legs: remove one`,
            ['wear', Math.max(dressIdx, skirtIdx)],
          ),
        ]
      : []
  const upper = wear.flatMap(({ kind }, i) => {
    const rank = kind === 'custom' ? undefined : LAYER_RANK[kind]
    return rank === undefined ? [] : [{ kind, i, rank }]
  })
  const order = upper.flatMap((inner, n): Problem[] => {
    const outer = upper.slice(0, n).find((one) => one.rank > inner.rank)
    if (!outer) return []
    const say = `wear goes from the inside out, but the ${inner.kind} (${at(inner.i)}) comes after the ${outer.kind} (${at(outer.i)})`
    return [error(`${say}: put the ${inner.kind} first`, ['wear', inner.i])]
  })
  return [...twice, ...rivals, ...dressSkirt, ...order]
}

function wearErrors(wear: unknown): Problem[] {
  if (!Array.isArray(wear) || wear.length > MOST_WEAR) return []
  const items = Array.from(wear).flatMap((item, i) => garmentErrors(item, ['wear', i]))
  return items.length ? items : orderErrors(wear as Garment[])
}

// ── A look with fields of its own ───────────────────────────────────────────

const MOST_VALUES = 40
/** The file is this person's; whether the program has such options is for who runs it to say. */
function lookErrors(look: unknown): Problem[] {
  if (!isRecord(look)) return []
  const { needed, other, like } = LOOK_FIELDS
  const unknown = Object.keys(look)
    .filter((key) => key !== needed && key !== other)
    .map((key) => {
      const near = nearest(key, [needed, other])
      const instead = near
        ? `did you mean "${near}"?`
        : `what the program is told goes into values: write look: { from: …, values: { ${key}: ${inFile(look[key])} } }`
      return error(`look: no field is called "${key}"; ${instead}`, ['look', key], key)
    })
  if (look.from === undefined)
    return [...unknown, error(`look needs from, the file of a program: write look: ${like}`, ['look'], 'from')]
  const file = fileMistake('look.from', look.from)
  const from = file
    ? [
        error(
          LOOKS.includes(look.from as never) ? `write look: ${look.from}, without from: that is for a file` : file,
          ['look', 'from'],
          'from',
        ),
      ]
    : []
  const { values } = look
  return [...unknown, ...from, ...optionValueErrors(values, ['look', 'values'], '{ edge: 0.3 }')]
}

// ── The whole text ──────────────────────────────────────────────────────────

function errorsOf(value: unknown): Problem[] {
  if (isRecord(value))
    return [...fieldErrors(value, PERSON, [], INSTEAD), ...lookErrors(value.look), ...wearErrors(value.wear)]
  if (typeof value === 'string')
    return [error('this is text, not a person yet: read the YAML first and hand in what it holds', [])]
  if (value === null || value === undefined)
    return [
      error('an empty file is no person: write {} for the average one, or fields like body, face, hair and wear', []),
    ]
  if (Array.isArray(value))
    return [
      error('a person has fields like body, face, hair and wear, got a list: check several people one by one', []),
    ]
  return [error(`a person has fields like body, face, hair and wear, got ${got(value)}`, [])]
}

// ── Warnings ────────────────────────────────────────────────────────────────

const ADULT = MEASURES.height.adult[0]
/** The share of the height that legs have, crotch to floor: outside of it one of the two is a slip. */
const LEGS = [0.38, 0.56] as const
const round = (n: number) => Math.round(n * 100) / 100

function measureWarnings({ body = {} }: Person, judged: boolean): Problem[] {
  const { height, chest, underbust, inseam } = body
  const child =
    height !== undefined && height < ADULT
      ? [
          warning(
            'measure',
            `body.height ${height} is below ${ADULT}: the model knows adults only, a child becomes a small adult; with look: puppet a small one looks like a child`,
            ['body', 'height'],
          ),
        ]
      : []
  if (judged) return child
  const far = MEASURE_NAMES.flatMap((name): Problem[] => {
    const value = body[name]
    const [low, high] = MEASURES[name].adult
    if (value === undefined || (value >= low && value <= high) || (name === 'height' && value < low)) return []
    const instead = value < low ? `${low} or more` : `${high} or less`
    return [
      warning('measure', `body.${name} ${value} is far from an adult's (${low} to ${high} m): try ${instead}`, [
        'body',
        name,
      ]),
    ]
  })
  const ribs =
    chest !== undefined && underbust !== undefined && underbust >= chest
      ? [
          warning(
            'measure',
            `body.underbust ${underbust} is not below body.chest ${chest}, which is measured at its widest: make underbust smaller, or leave it out`,
            ['body', 'underbust'],
          ),
        ]
      : []
  const legs =
    height !== undefined && inseam !== undefined && (inseam < LEGS[0] * height || inseam > LEGS[1] * height)
      ? [
          warning(
            'measure',
            `body.inseam ${inseam} at a height of ${height}: legs are ${LEGS[0]} to ${LEGS[1]} of the height, try ${round(0.46 * height)}`,
            ['body', 'inseam'],
          ),
        ]
      : []
  return [...child, ...far, ...ribs, ...legs]
}

const rgb = (color: string) => [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16))
/** How far two colors are apart, as the sum over red, green and blue. */
const apart = (a: string, b: string) => rgb(a).reduce((sum, part, i) => sum + Math.abs(part - rgb(b)[i]!), 0)
const LIKE_SKIN = 24

function wearWarnings({ wear = [], skin }: Person): Problem[] {
  const bare = wear.flatMap((garment, i): Problem[] => {
    if (
      (garment.kind !== 'jacket' && garment.kind !== 'coat') ||
      !garment.open ||
      wear.slice(0, i).some(({ kind }) => {
        const sort = sortOf(kind)
        return sort === 'top' || sort === 'dress' || sort === 'custom'
      })
    )
      return []
    return [
      warning(
        'wear',
        `wear[${i}]: an open ${garment.kind} with nothing under it shows bare skin: put a shirt before it, or leave open out`,
        ['wear', i, 'open'],
      ),
    ]
  })
  const tone = skin?.color ?? USUAL.skin.color
  const naked = wear.flatMap((garment, i): Problem[] => {
    if (!garment.color || sortOf(garment.kind) === 'shoes' || apart(garment.color, tone) > LIKE_SKIN) return []
    const label = garment.kind === 'custom' ? (garment as CustomGarment).from : garment.kind
    return [
      warning(
        'color',
        `wear[${i}].color "${garment.color}" is almost that of the skin ("${tone}"): the ${label} will look like bare skin, take another color`,
        ['wear', i, 'color'],
      ),
    ]
  })
  return [...bare, ...naked]
}

function hairWarnings({ hair }: Person): Problem[] {
  if (hair?.style !== 'bald') return []
  return (['length', 'volume', 'part', 'color'] as const)
    .filter((field) => hair[field] !== undefined)
    .map((field) =>
      warning('hair', `hair.${field} does nothing on a bald head: leave it out, or take another style`, [
        'hair',
        field,
      ]),
    )
}

function warningsOf(person: Person, judge: CheckOptions['judge']): Problem[] {
  // What is far from real people is fine for a puppet; what it has no place for is not.
  if (person.look === 'puppet') return [...puppetNotes(person), ...wearWarnings(person), ...hairWarnings(person)]
  // What a program makes of a measure is its own matter.
  if (programOf(person)) return [...wearWarnings(person), ...hairWarnings(person)]
  const model = judge?.(person) ?? []
  const errors = model.filter(({ severity }) => severity === 'error')
  if (errors.length) return errors
  return [...measureWarnings(person, judge !== undefined), ...model, ...wearWarnings(person), ...hairWarnings(person)]
}

/**
 * What is wrong with a person: its errors, or the warnings of one without any. Takes what a YAML or JSON reader made of
 * the file. `path` leads to the place in the file. With `look: puppet` the warnings are those for a puppet: the fields
 * that do not show on one, and nothing about how likely its measures are. With a look that is a program there are only
 * those about clothes and hair; whether the program is there and has such options is for who runs it to say.
 */
export function checkPerson(given: unknown, options: CheckOptions = {}): Problem[] {
  const errors = errorsOf(given)
  return errors.length ? errors : warningsOf(given as Person, options.judge)
}

/** The person as a copy of its own, or throws with all errors in one text. */
export function readPerson(given: unknown): Person {
  const errors = errorsOf(given)
  if (errors.length)
    throw new Error(`This is no person yet:\n${errors.map(({ message }) => `- ${message}`).join('\n')}`)
  return structuredClone(given) as Person
}
