/**
 * The fields of a person's file and what may be in them: one table for the check, the JSON Schema and the guide.
 * A `Test` says in words what a value must be; `mistake` knows the ways people and models get it wrong.
 */
import { nearest } from './find.js'
import type { Build, GarmentKind, HairStyle, LookName, MeasureName, Walk } from './types.js'

export type JsonSchema = Record<string, unknown>

/** Says what a value must be, or nothing when it is fine; `schema` says the same as far as a JSON Schema can. */
export interface Test {
  (value: unknown): string | undefined
  schema: JsonSchema
  /** The same in a few words, for a table: `0 to 1`. */
  brief: string
  /** A whole message for a known mistake: `name` is the field as written, `body.height`. */
  mistake?: (name: string, value: unknown) => string | undefined
}

export interface Field {
  must: Test
  /** One line for the guide and the schema. */
  text: string
  /** What applies when it is left out. */
  usual?: string
}
export interface Group {
  fields: Shape
  text: string
  usual?: string
  /** How one is written, for the message to who wrote something else. */
  like: string
  /** The field somebody means who writes a plain value: `hair: bob`. */
  short?: string
  needed?: readonly string[]
}
export type Shape = Record<string, Field | Group>

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
export const isGroup = (entry: Field | Group): entry is Group => 'fields' in entry

/** What a table has for a word somebody wrote: its own entries only, not what every object has (`constructor`). */
export const known = <T>(table: Record<string, T>, word: string): T | undefined =>
  Object.hasOwn(table, word) ? table[word] : undefined

/** So many letters of a value stand in a message. */
const SHORT = 60
/** The start of some data, as much as `SHORT` letters can show: what is said of a value costs no more when it has no end. */
function startOf(given: unknown): unknown {
  let left = SHORT
  const above: unknown[] = []
  const start = (value: unknown): unknown => {
    if (typeof value === 'string') return value.slice(0, SHORT)
    if (typeof value !== 'object' || value === null) return value
    const { toJSON } = value as { toJSON?: unknown }
    if (typeof toJSON === 'function') return `${toJSON.call(value)}`.slice(0, SHORT)
    if (above.includes(value)) throw new Error('it contains itself')
    above.push(value)
    const own: unknown[] | Record<string, unknown> = Array.isArray(value) ? [] : {}
    for (const key of keysOf(value)) {
      if (left-- <= 0) break
      const one = start((value as Record<string | number, unknown>)[key])
      if (Array.isArray(own)) own.push(one)
      else Object.defineProperty(own, `${key}`.slice(0, SHORT), { value: one, enumerable: true, configurable: true })
    }
    above.pop()
    return own
  }
  return start(given)
}
/** The keys of a list or a record one by one: nobody writes down ten million of them first. */
export function* keysOf(value: object): Generator<string | number> {
  if (Array.isArray(value) || ArrayBuffer.isView(value)) {
    const { length = 0 } = value as { length?: number }
    for (let i = 0; i < length; i++) yield i
    return
  }
  for (const key in value) if (Object.hasOwn(value, key)) yield key
}

/** A value as it would stand in a file, short. */
export function got(value: unknown): string {
  if (value === undefined) return 'nothing'
  try {
    // JSON has no NaN and writes null for it: say what it is.
    const named = (_: string, one: unknown) =>
      typeof one === 'number' && !Number.isFinite(one) ? `\u0000${one}\u0000` : one
    const text = JSON.stringify(startOf(value), named) ?? String(value)
    return text.replace(/"\\u0000(-?\w+)\\u0000"/g, '$1').slice(0, SHORT)
  } catch {
    // It contains itself, or a number JSON doesn't have.
    return 'something no file can hold'
  }
}

const test = (
  brief: string,
  schema: JsonSchema,
  check: (value: unknown) => string | undefined,
  mistake?: Test['mistake'],
): Test => Object.assign((value: unknown) => check(value), { brief, schema, ...(mistake && { mistake }) })

/** Without the zeros and the noise that dividing leaves. */
const tidy = (n: number) => Number(n.toFixed(4))
const inside = (v: unknown, low: number, high: number): v is number => typeof v === 'number' && v >= low && v <= high

/** A number that somebody wrote as text, with or without a unit: `"1.68"`, `"168 cm"`. */
function written(value: unknown): { n: number; unit: string } | undefined {
  if (typeof value !== 'string') return undefined
  const found = /^\s*(-?\d+(?:[.,]\d+)?)\s*(%|[a-z]*)\s*$/i.exec(value)
  return found ? { n: Number(found[1]!.replace(',', '.')), unit: found[2]!.toLowerCase() } : undefined
}

/** What somebody meant who wrote a number in another unit. */
function meant(value: unknown, low: number, high: number, steps: readonly number[]): number | undefined {
  const text = written(value)
  const n = text ? text.n : value
  if (typeof n !== 'number' || !Number.isFinite(n)) return undefined
  if (text && inside(n, low, high) && ['', 'm'].includes(text.unit)) return n
  const step = steps.find((by) => inside(n / by, low, high))
  return step ? tidy(n / step) : undefined
}

// ── Measures ────────────────────────────────────────────────────────────────

/** What a number in metres may be at all, and where adults are: outside of that it is a warning. */
export interface MeasureRange {
  range: readonly [number, number]
  adult: readonly [number, number]
  text: string
}
export const MEASURES: Record<MeasureName, MeasureRange> = {
  height: { range: [1, 2.4], adult: [1.45, 2.1], text: 'Standing, without shoes.' },
  chest: { range: [0.5, 2], adult: [0.7, 1.5], text: 'Around the chest at its widest.' },
  underbust: { range: [0.5, 1.8], adult: [0.6, 1.35], text: 'Around the ribs, below the chest.' },
  waist: { range: [0.4, 2], adult: [0.55, 1.5], text: 'Around the belly at the navel.' },
  hip: { range: [0.5, 2], adult: [0.75, 1.55], text: 'Around the hips at their widest.' },
  neck: { range: [0.2, 0.7], adult: [0.28, 0.5], text: 'Around the neck.' },
  shoulders: { range: [0.25, 0.8], adult: [0.36, 0.6], text: 'Outer breadth, across the upper arms.' },
  upperArm: { range: [0.15, 0.7], adult: [0.2, 0.46], text: 'Around one upper arm.' },
  thigh: { range: [0.3, 1.1], adult: [0.4, 0.82], text: 'Around one thigh.' },
  arm: { range: [0.35, 0.9], adult: [0.46, 0.7], text: 'Shoulder to wrist, along the bones.' },
  inseam: { range: [0.45, 1.2], adult: [0.62, 0.98], text: 'Crotch to floor.' },
}
export const MEASURE_NAMES = Object.keys(MEASURES) as MeasureName[]

/** Metres, which people write as centimetres or millimetres. */
export function metres(low: number, high: number): Test {
  return test(
    `${low} to ${high} m`,
    { type: 'number', minimum: low, maximum: high },
    (v) => (inside(v, low, high) ? undefined : `a number from ${low} to ${high} (metres)`),
    (name, v) => {
      const instead = meant(v, low, high, [100, 1000])
      if (instead === undefined) return undefined
      if (typeof v === 'string') return `${name} must be a number in metres, without quotes or a unit: write ${instead}`
      return `${name} is ${got(v)} m: measures are in metres, write ${instead}`
    },
  )
}

// ── Numbers from 0 to 1, deviations, factors ────────────────────────────────

/** A share from 0 to 1, which people write as a percentage or as a word. */
function share(words: Record<string, number> = {}): Test {
  const all = Object.keys(words)
  return test(
    '0 to 1',
    { type: 'number', minimum: 0, maximum: 1 },
    (v) => (inside(v, 0, 1) ? undefined : 'a number from 0 to 1'),
    (name, v) => {
      if (typeof v === 'string' && Object.hasOwn(words, v.toLowerCase()))
        return `${name} must be a number from 0 to 1: for ${v} write ${words[v.toLowerCase()]}`
      const instead = meant(v, 0, 1, [100])
      if (instead !== undefined) return `${name} is ${got(v)}: it goes from 0 to 1, write ${instead}`
      if (typeof v !== 'string' || !all.length) return undefined
      return `${name} must be a number from 0 to 1 (${all.map((word) => `${word}: ${words[word]}`).join(', ')}), got ${got(v)}`
    },
  )
}

const DEVIATION = 'a number from -3 to 3 (0 is the average, 1 more than about 84 in 100 people have)'
const deviation = test('-3 to 3', { type: 'number', minimum: -3, maximum: 3 }, (v) =>
  inside(v, -3, 3) ? undefined : DEVIATION,
)

/** A factor on what the body would have, which people write as a percentage. */
function factor(low: number, high: number): Test {
  return test(
    `${low} to ${high}`,
    { type: 'number', minimum: low, maximum: high },
    (v) => (inside(v, low, high) ? undefined : `a factor from ${low} to ${high} (1 is natural)`),
    (name, v) => {
      const instead = meant(v, low, high, [100])
      return instead === undefined ? undefined : `${name} is ${got(v)}: it is a factor, 1 is natural; write ${instead}`
    },
  )
}

// ── Colours ─────────────────────────────────────────────────────────────────

/** Names people use for colours, with what to write for them. */
export const COLOR_NAMES: Record<string, string> = {
  ...{ black: '#1c1c1c', white: '#f4f2ec', gray: '#8a8a8a', grey: '#8a8a8a', silver: '#c4c4c4' },
  ...{ red: '#c0392b', orange: '#e08a2c', yellow: '#e8c547', green: '#4f8a4b', blue: '#3b6ea5' },
  ...{ purple: '#7a4f9a', violet: '#7a4f9a', pink: '#e38fa8', brown: '#6b4a32', beige: '#d8c7a6' },
  ...{ navy: '#2f3e55', teal: '#2f7f7b', olive: '#77783c', maroon: '#7a2e35', tan: '#c9a27a' },
  ...{ gold: '#c9a13a', cream: '#efe6d0', khaki: '#b5a572', turquoise: '#3fb5ad', lime: '#9bc53d' },
  ...{ blond: '#d8b878', blonde: '#d8b878', ginger: '#b5562a', auburn: '#7a3b24', brunette: '#4a3324' },
  ...{ hazel: '#8a6b3a', denim: '#4a6584', charcoal: '#3a3d42' },
}

const HEX6 = /^#[0-9a-f]{6}$/i
/** As it is written in a file. */
const quoted = (color: string) => `"${color.toLowerCase()}"`

function colorMistake(name: string, v: unknown): string | undefined {
  if (v === null) return `${name} is empty: in YAML a # starts a comment, write it in quotes, "#d9a07e"`
  const start = `${name}: write a color as "#rrggbb"`
  if (typeof v === 'number') return `${start} in quotes, got the number ${got(v)}`
  if (typeof v !== 'string') return undefined
  const text = v.trim()
  const short = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(text)
  if (short)
    return `${start} with all six digits, ${quoted(`#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`)}`
  if (/^[0-9a-f]{6}$/i.test(text)) return `${start} with its #, ${quoted(`#${text}`)}`
  const clear = /^#?([0-9a-f]{6})[0-9a-f]{2}$/i.exec(text)
  if (clear) return `${start}, nothing is see-through: ${quoted(`#${clear[1]}`)}`
  const parts = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/i.exec(text)
  if (parts) {
    const hex = parts.slice(1, 4).map((part) => Math.min(255, Number(part)).toString(16).padStart(2, '0'))
    return `${start}, ${quoted(`#${hex.join('')}`)}`
  }
  const tone = known(COLOR_NAMES, text.toLowerCase().replace(/[\s_-]/g, ''))
  return tone ? `${start}, for ${text} ${quoted(tone)}` : `${start}, got ${got(v)}`
}

export const color = test(
  '"#rrggbb"',
  { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
  (v) => (typeof v === 'string' && HEX6.test(v) ? undefined : 'a color like "#d9a07e"'),
  colorMistake,
)

// ── Words, seeds, texts ─────────────────────────────────────────────────────

/** More words than these are not listed when one of them is near. */
const MANY = 24

/** One of some words; `also` are words people use for them. */
export function oneOf(values: readonly string[], also: Record<string, string> = {}): Test {
  const all = values.map((value) => `"${value}"`).join(', ')
  return test(
    values.join(', '),
    { enum: [...values] },
    (v) => (values.includes(v as string) ? undefined : `one of ${all}`),
    (name, v) => {
      if (typeof v !== 'string') return undefined
      const like = known(also, v.toLowerCase()) ?? nearest(v, values)
      const others = values.length > MANY ? '' : ` There are ${all}`
      return like ? `${name}: there is no "${v}"; did you mean "${like}"?${others}` : undefined
    },
  )
}

const seed = test('a whole number', { type: 'integer', minimum: 0 }, (v) =>
  Number.isSafeInteger(v) && (v as number) >= 0 ? undefined : 'a whole number like 7; another one is another person',
)
const LONGEST_NAME = 60
const name = test('a text', { type: 'string', pattern: '\\S', maxLength: LONGEST_NAME }, (v) =>
  typeof v === 'string' && v.trim() && v.length <= LONGEST_NAME ? undefined : `a text of up to ${LONGEST_NAME} letters`,
)
const version = test('0', { const: 0 }, (v) => (v === 0 ? undefined : '0, or leave it out: people are still a trial'))
export const boolean = test(
  'true, false',
  { type: 'boolean' },
  (v) => (typeof v === 'boolean' ? undefined : 'true or false'),
  (name, v) =>
    typeof v === 'string' && /^(true|false|yes|no)$/i.test(v)
      ? `${name} must be true or false without quotes, got ${got(v)}`
      : undefined,
)

export const BUILDS: readonly Build[] = ['person', 'woman', 'man']
export const LOOKS: readonly LookName[] = ['natural', 'puppet']
export const WALKS: readonly Walk[] = ['calm', 'lively', 'tired', 'proud']
export const HAIR_STYLES: readonly HairStyle[] = [
  ...(['bald', 'buzz', 'crop', 'side', 'bob'] as const),
  ...(['long', 'bun', 'ponytail', 'curls'] as const),
]
export const PARTS = ['left', 'middle', 'right'] as const
export const NECKS = ['crew', 'v', 'scoop', 'square', 'boat', 'collar', 'roll'] as const
export const TOPS = ['shirt', 'sweater', 'jacket', 'coat'] as const
export const BOTTOMS = ['trousers', 'skirt'] as const
export const DRESSES = ['dress'] as const
export const SHOES = ['shoes', 'boots', 'sandals'] as const
export const GARMENT_KINDS: readonly GarmentKind[] = [...TOPS, ...BOTTOMS, ...DRESSES, ...SHOES]
/** Most things anybody wears at once. */
export const MOST_WEAR = 6

// ── What applies where the file says nothing ────────────────────────────────

/** Every default as data: who grows a figure reads them here, so the guide stays true. */
export const USUAL = {
  look: 'natural',
  build: 'person',
  manner: 'calm',
  skin: { color: '#d9a07e', blush: 0.3 },
  eyes: '#6b4a32',
  hair: { style: 'crop', length: 0.5, volume: 0.5, part: 'left', color: '#4a3324' },
  fit: 0.3,
  shirt: { color: '#e9e5dc', sleeves: 0.35, length: 0.5, neck: 'crew' },
  sweater: { color: '#7a8c6e', sleeves: 1, length: 0.5, neck: 'crew' },
  jacket: { color: '#3d4654', sleeves: 1, length: 0.6, neck: 'collar', open: false },
  coat: { color: '#3b3530', sleeves: 1, length: 0.7, neck: 'collar', open: false },
  trousers: { color: '#3b4a5e', length: 1, flare: 0, pleats: 0 },
  skirt: { color: '#7b4a5a', length: 0.5, flare: 0.4, pleats: 0 },
  dress: { color: '#7d3a4b', sleeves: 0.35, length: 0.55, neck: 'scoop', flare: 0.45, pleats: 0 },
  custom: { color: '#6b7078' },
  shoes: { color: '#4a3b32', soleColor: '#e8e4da', soleHeight: 0.025 },
  boots: { color: '#3a2c25', soleColor: '#2a211c', soleHeight: 0.025, shaft: 0.35 },
  sandals: { color: '#8a6a4a', soleColor: '#5a4632', soleHeight: 0.025 },
  /** What somebody wears who says nothing about it. */
  wear: [{ kind: 'shirt' }, { kind: 'trousers' }, { kind: 'shoes' }],
} as const

// ── A look or garment that is a program ─────────────────────────────────────

/**
 * A path from the text to its program, written the same on every computer: with `/`, beside the text (`blocks.figure.ts`,
 * `../styles/blocks.figure.ts`) or from a root (`/styles/blocks.figure.ts`). Where it may lead is the host's to say: it
 * finds the file, and keeps to what the person may read.
 */
/** Line breaks and all else that is no letter: no name of a file has them, and `.` in a pattern stops at some. */
const SIGNS = String.raw`\u0000-\u001f\u007f-\u009f\u2028\u2029`
const WRITTEN = String.raw`^(?!.*//)[^\\:*?"<>|%${SIGNS}]*[^/\\:*?"<>|%${SIGNS}]\.figure\.ts$`
const WEAR_WRITTEN = String.raw`^(?!.*//)[^\\:*?"<>|%${SIGNS}]*[^/\\:*?"<>|%${SIGNS}]\.wear\.ts$`
const FIGURE_FILE = new RegExp(WRITTEN)
const WEAR_FILE = new RegExp(WEAR_WRITTEN)
const SIGN = new RegExp(`[${SIGNS}]`)
const NOT_IN_A_NAME = new RegExp(`[%${SIGNS}]`, 'g')
const LONGEST_FILE = 200
const LIKE_LOOK = '{ from: blocks.figure.ts, values: { edge: 0.3 } }'

function programFileMistake(
  name: string,
  v: unknown,
  kind: 'figure' | 'wear',
  pattern: RegExp,
  sample: string,
  folder: string,
  about: string,
): string | undefined {
  const ending = `.${kind}.ts`
  if (typeof v !== 'string') return `${name} must be the file of a program like ${sample}${ending}, got ${got(v)}`
  if (v.length <= LONGEST_FILE && pattern.test(v)) return undefined
  const bareOf = (path: string) =>
    path.replace(NOT_IN_A_NAME, '').replace(new RegExp(`(\\.${kind})?(\\.[cm]?[jt]sx?)?$`), '')
  if (SIGN.test(v)) {
    const bare = bareOf(v.split(/[/\\]/).at(-1)!)
    return `${name} has a line break or another sign that no name of a file has: write ${bare || sample}${ending}, got ${got(v)}`
  }
  if (!v.endsWith(ending)) {
    const bare = bareOf(v)
    return `${name}: a program that ${about} is a file that ends in ${ending}: write ${bare || sample}${ending}`
  }
  const file = v
    .split(/[/\\:]/)
    .at(-1)!
    .replace(NOT_IN_A_NAME, '')
    .replace(/[*?"<>|]/g, '')
  return `${name} must be a path of up to ${LONGEST_FILE} signs written with /, like ${folder}/${file === ending ? `${sample}${ending}` : file}, without \\, //, %, : or a sign like * and ?, got ${got(v)}`
}

/** The path of a figure program, or what is wrong with it. */
export const fileMistake = (name: string, v: unknown): string | undefined =>
  programFileMistake(name, v, 'figure', FIGURE_FILE, 'blocks', 'styles', 'draws people')

/** The path of a garment program, or what is wrong with it. */
export const wearFileMistake = (name: string, v: unknown): string | undefined =>
  programFileMistake(name, v, 'wear', WEAR_FILE, 'cape', 'wear', 'draws garments')
/** What every object has already: a value of that name would be there without being set, or change the object. */
const RESERVED = [
  ...['__proto__', 'constructor', 'prototype', 'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable'],
  ...['toLocaleString', 'toString', 'valueOf'],
  ...['__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__'],
]
/** Whether an option of a program can be called so, and whether this can be its value. */
export const isOptionName = (name: string): boolean => !RESERVED.includes(name)
export const isOptionValue = (v: unknown): v is string | number | boolean =>
  typeof v === 'string' || typeof v === 'boolean' || Number.isFinite(v)

const looksLikeFile = (v: unknown): v is string => typeof v === 'string' && /[/\\]|\.[a-z]+$/i.test(v)
const lookWords = oneOf(LOOKS, {
  ...{ real: 'natural', realistic: 'natural', human: 'natural', doll: 'puppet', toy: 'puppet' },
})
const fileSchema = { type: 'string', pattern: WRITTEN, maxLength: LONGEST_FILE }
/** Its fields, when it has some, are looked at by the check. */
const look = test(
  `${LOOKS.join(', ')}, a file`,
  {
    anyOf: [
      { enum: [...LOOKS] },
      fileSchema,
      {
        type: 'object',
        properties: {
          from: { ...fileSchema, description: 'The program.' },
          values: {
            type: 'object',
            propertyNames: { not: { enum: RESERVED } },
            additionalProperties: { type: ['string', 'number', 'boolean'] },
            description: 'Options of the program by their names.',
          },
        },
        required: ['from'],
        additionalProperties: false,
      },
    ],
  },
  (v) =>
    isRecord(v) || (typeof v === 'string' && !lookWords(v)) || (looksLikeFile(v) && !fileMistake('look', v))
      ? undefined
      : `${LOOKS.map((one) => `"${one}"`).join(', ')} or a program like blocks.figure.ts`,
  (name, v) => (looksLikeFile(v) ? fileMistake(name, v) : lookWords.mistake?.(name, v)),
)
export const LOOK_FIELDS = { needed: 'from', other: 'values', like: LIKE_LOOK } as const

// ── The table ───────────────────────────────────────────────────────────────

const each = (fields: string, text: (field: string) => string, must: Test = deviation): Shape =>
  Object.fromEntries(fields.split(' ').map((field) => [field, { must, text: text(field), usual: '0' }]))
const part = (like: string, text: string, fields: Shape): Group => ({
  text,
  like,
  fields,
  ...('color' in fields && { short: 'color' }),
})
const ofTheHair = 'that of the hair'

const BODY: Shape = {
  build: {
    must: oneOf(BUILDS, { female: 'woman', male: 'man', f: 'woman', m: 'man', average: 'person', neutral: 'person' }),
    text: 'Whose body it is before any measure: the most likely woman, man or person.',
    usual: `${USUAL.build}, the average of all`,
  },
  ...Object.fromEntries(
    MEASURE_NAMES.map((measure) => {
      const { range, text } = MEASURES[measure]
      return [measure, { must: metres(...range), text, usual: 'follows from the others' }]
    }),
  ),
  seed: { must: seed, text: 'Another body with the same measures.', usual: 'the seed of the person' },
}

const FACE: Shape = {
  shape: part(
    '{ width: 0.5 }',
    'The whole head.',
    each('width length depth', (field) => `Its ${field}.`),
  ),
  jaw: part('{ width: 0.8 }', 'Jaw and chin.', {
    ...each('width', () => 'How wide the jaw is.'),
    ...each('chin', () => 'How far the chin stands out.'),
    ...each('height', () => 'From mouth to chin.'),
  }),
  cheeks: part('{ full: 1 }', 'The cheeks.', {
    ...each('width', () => 'How wide the cheekbones are.'),
    ...each('full', () => 'How full they are.'),
  }),
  nose: part('{ width: -0.5 }', 'The nose.', {
    ...each('length width', (field) => `Its ${field}.`),
    ...each('depth', () => 'How far it stands out.'),
  }),
  mouth: part('{ width: 0.5 }', 'The mouth.', {
    ...each('width', () => 'How wide it is.'),
    ...each('full', () => 'How full the lips are.'),
    color: { must: color, text: 'Of the lips.', usual: 'a little redder than the skin' },
  }),
  eyes: part('{ color: "#5b7f95" }', 'The eyes.', {
    ...each('size', () => 'How large they are.'),
    ...each('apart', () => 'How far from each other.'),
    ...each('tilt', () => 'Above 0 the outer corners are higher.'),
    color: { must: color, text: 'Of the iris.', usual: quoted(USUAL.eyes) },
  }),
  brows: part('{ thick: 1 }', 'The eyebrows.', {
    ...each('height', () => 'How high above the eyes.'),
    ...each('thick', () => 'How thick they are.'),
    color: { must: color, text: 'Their color.', usual: ofTheHair },
  }),
  ears: part(
    '{ size: 1 }',
    'The ears.',
    each('size', () => 'How large they are.'),
  ),
  seed: { must: seed, text: 'Another face with the same fields.', usual: 'the seed of the person' },
}

const STYLE: Shape = {
  head: { must: factor(0.85, 1.5), text: 'Size of the head against the body.', usual: '1' },
  eyes: { must: factor(0.8, 1.6), text: 'Size of the eyes in the face.', usual: '1' },
  hands: { must: factor(0.8, 1.6), text: 'Size of the hands.', usual: '1' },
  feet: { must: factor(0.8, 1.6), text: 'Size of the feet.', usual: '1' },
  plain: {
    must: share(),
    text: '0 keeps every feature of the face, 1 leaves the average face: simpler and calmer.',
    usual: '0',
  },
}

const SKIN: Shape = {
  color: { must: color, text: 'Of the skin.', usual: quoted(USUAL.skin.color) },
  blush: { must: share(), text: 'How red cheeks, nose and ears are.', usual: `${USUAL.skin.blush}` },
}

const HAIR: Shape = {
  style: {
    must: oneOf(HAIR_STYLES, {
      ...{ none: 'bald', shaved: 'buzz', short: 'crop', pixie: 'crop', curly: 'curls' },
      tail: 'ponytail',
    }),
    text: 'The cut.',
  },
  length: {
    must: share({ short: 0.2, medium: 0.5, long: 1 }),
    text: 'Of what the style allows.',
    usual: `${USUAL.hair.length}`,
  },
  volume: { must: share({ flat: 0.1, medium: 0.5, full: 1 }), text: 'How full it is.', usual: `${USUAL.hair.volume}` },
  part: {
    must: oneOf(PARTS, { center: 'middle', centre: 'middle' }),
    text: 'Where it is parted.',
    usual: USUAL.hair.part,
  },
  color: { must: color, text: 'Its color.', usual: quoted(USUAL.hair.color) },
}

const byKind = <K extends string>(kinds: readonly K[], value: (kind: K) => unknown): string =>
  kinds.map((kind) => `${kind}: ${value(kind)}`).join(', ')
const clothColor = (kinds: readonly GarmentKind[]): Field => ({
  must: color,
  text: 'Its color.',
  usual: byKind(kinds, (kind) => quoted(USUAL[kind].color)),
})
const fit: Field = {
  must: share({ tight: 0, snug: 0.15, regular: 0.3, loose: 1 }),
  text: '0 tight, 1 loose.',
  usual: `${USUAL.fit}`,
}

const wearFileSchema = { type: 'string', pattern: WEAR_WRITTEN, maxLength: LONGEST_FILE }
const valuesSchema = {
  type: 'object',
  maxProperties: 40,
  propertyNames: { not: { enum: RESERVED } },
  additionalProperties: { type: ['string', 'number', 'boolean'] },
  description: 'Options of the program by their names.',
}
const wearFile = test(
  'a .wear.ts file',
  wearFileSchema,
  (v) => (typeof v === 'string' && !wearFileMistake('from', v) ? undefined : 'a garment program like cape.wear.ts'),
  wearFileMistake,
)
const wearValues = test('options by name', valuesSchema, (v) =>
  isRecord(v) ? undefined : 'options by name like { length: 0.8 }',
)
const neckTest = oneOf(NECKS, {
  ...{ round: 'crew', turtleneck: 'roll', turtle: 'roll', polo: 'collar', 'v-neck': 'v' },
  ...{ bateau: 'boat', u: 'scoop', 'u-neck': 'scoop' },
})
const pleatsField: Field = {
  must: share({ none: 0, soft: 0.35, crisp: 0.7, sharp: 1 }),
  text: '0 smooth, 1 deep crisp pleats.',
  usual: '0',
}

/** The fields of what is worn, by the sorts of it. */
export const WEAR = {
  top: {
    kind: { must: oneOf(TOPS), text: 'What it is.' },
    color: clothColor(TOPS),
    fit,
    sleeves: {
      must: share({ none: 0, sleeveless: 0, short: 0.35, elbow: 0.5, long: 1 }),
      text: '0 at the shoulder, 0.5 the elbow, 1 the wrist.',
      usual: byKind(TOPS, (kind) => USUAL[kind].sleeves),
    },
    length: {
      must: share({ short: 0.2, cropped: 0.2, hip: 0.5, long: 1 }),
      text: '0 ribs, 0.5 hip, 1 mid-thigh (coat: 0 hip, 0.5 knee, 1 ankle).',
      usual: byKind(TOPS, (kind) => USUAL[kind].length),
    },
    neck: {
      must: neckTest,
      text: 'Its neckline.',
      usual: byKind(TOPS, (kind) => USUAL[kind].neck),
    },
    open: { must: boolean, text: 'Jackets and coats only: worn open.', usual: 'false' },
  },
  bottom: {
    kind: { must: oneOf(BOTTOMS), text: 'What it is.' },
    color: clothColor(BOTTOMS),
    fit,
    length: {
      must: share({ short: 0.3, knee: 0.5, long: 1, ankle: 1 }),
      text: '0 at the hip, 0.5 the knee, 1 the ankle.',
      usual: byKind(BOTTOMS, (kind) => USUAL[kind].length),
    },
    flare: {
      must: share(),
      text: 'How much wider it gets downwards.',
      usual: byKind(BOTTOMS, (kind) => USUAL[kind].flare),
    },
    pleats: { ...pleatsField, text: 'Skirts only: 0 smooth, 1 deep crisp pleats.' },
  },
  dress: {
    kind: { must: oneOf(DRESSES), text: 'A dress: bodice and skirt.' },
    color: clothColor(DRESSES),
    fit,
    sleeves: {
      must: share({ none: 0, sleeveless: 0, short: 0.35, elbow: 0.5, long: 1 }),
      text: '0 at the shoulder, 0.5 the elbow, 1 the wrist.',
      usual: `${USUAL.dress.sleeves}`,
    },
    length: {
      must: share({ short: 0.3, knee: 0.5, long: 1, ankle: 1 }),
      text: '0 at the hip, 0.5 the knee, 1 the ankle.',
      usual: `${USUAL.dress.length}`,
    },
    neck: {
      must: neckTest,
      text: 'Its neckline.',
      usual: USUAL.dress.neck,
    },
    flare: {
      must: share(),
      text: 'How much wider the skirt gets downwards.',
      usual: `${USUAL.dress.flare}`,
    },
    pleats: pleatsField,
    belt: { must: color, text: 'Optional waist belt color.', usual: 'none' },
  },
  shoes: {
    kind: { must: oneOf(SHOES), text: 'What it is.' },
    color: clothColor(SHOES),
    soleColor: { must: color, text: 'Of the sole.', usual: byKind(SHOES, (kind) => quoted(USUAL[kind].soleColor)) },
    soleHeight: {
      must: metres(0, 0.12),
      text: 'How thick the sole is; the person stands that much higher.',
      usual: '0.025',
    },
    shaft: {
      must: share({ ankle: 0, knee: 1 }),
      text: 'Boots only: 0 ends at the ankle, 1 at the knee.',
      usual: `${USUAL.boots.shaft}`,
    },
  },
  custom: {
    kind: { must: oneOf(['custom']), text: 'Drawn by a `.wear.ts` program.' },
    from: { must: wearFile, text: 'The garment program file (`docs/wear.md`).' },
    color: { must: color, text: 'Its base color.', usual: quoted(USUAL.custom.color) },
    fit,
    values: { must: wearValues, text: 'Options of the program by name.', usual: '{}' },
  },
} satisfies Record<string, Shape>
export type Sort = keyof typeof WEAR

export const sortOf = (kind: unknown): Sort | undefined =>
  TOPS.includes(kind as never)
    ? 'top'
    : BOTTOMS.includes(kind as never)
      ? 'bottom'
      : DRESSES.includes(kind as never)
        ? 'dress'
        : SHOES.includes(kind as never)
          ? 'shoes'
          : kind === 'custom'
            ? 'custom'
            : undefined

/** Fields that only some kinds have. */
export const ONLY: Record<string, { kinds: readonly GarmentKind[]; say: string }> = {
  open: { kinds: ['jacket', 'coat'], say: 'only a jacket or coat can be worn open' },
  pleats: { kinds: ['skirt', 'dress'], say: 'only a skirt or dress has pleats' },
  shaft: { kinds: ['boots'], say: 'only boots have a shaft' },
}

const wear = test(
  `a list of up to ${MOST_WEAR} garments`,
  { type: 'array', maxItems: MOST_WEAR },
  (v) =>
    Array.isArray(v) && v.length <= MOST_WEAR
      ? undefined
      : `a list of up to ${MOST_WEAR} garments, like [{ kind: shirt }, { kind: trousers }]`,
  (name, v) =>
    typeof v === 'string' || isRecord(v)
      ? `${name} must be a list, from the inside out: write [{ kind: shirt }, { kind: trousers }, { kind: shoes }], got ${got(v)}`
      : undefined,
)

export const PERSON: Shape = {
  version: {
    must: version,
    text: 'Left out or 0: a trial, another release may grow another person from the same file.',
  },
  name: { must: name, text: 'What they are called.' },
  seed: {
    must: seed,
    text: 'Another person: what body and face leave open follows from it. 0 is a seed like any other.',
    usual: 'the most likely person',
  },
  look: {
    must: look,
    text: '`natural`: a body grown from its measures. `puppet`: a simple round figure, large head, small body.',
    usual: USUAL.look,
  },
  body: {
    text: 'Measures in metres. Those given are met, the others follow.',
    like: '{ height: 1.68, waist: 0.74 }',
    fields: BODY,
  },
  face: {
    text: 'Each number goes from -3 to 3: 0 is the average, 1 more than about 84 in 100 people have, 2 is striking.',
    like: '{ nose: { width: -0.5 } }',
    fields: FACE,
  },
  style: {
    text: 'Proportions as a drawing has them, each a factor on what the body would have. { head: 1.3, eyes: 1.5 } is a cartoon.',
    like: '{ head: 1.3, eyes: 1.5 }',
    fields: STYLE,
  },
  skin: { text: 'The skin.', like: '{ color: "#d9a07e" }', short: 'color', fields: SKIN },
  hair: {
    text: 'The hair.',
    usual: `a short ${USUAL.hair.style}; { style: bald } for none`,
    like: '{ style: bob, color: "#5a3825" }',
    short: 'style',
    fields: HAIR,
  },
  wear: {
    must: wear,
    text: 'What they wear, from the inside out.',
    usual: 'shirt, trousers and shoes; [] for nothing',
  },
  manner: {
    must: oneOf(WALKS, { relaxed: 'calm', energetic: 'lively', sleepy: 'tired', confident: 'proud' }),
    text: 'How they walk and stand.',
    usual: USUAL.manner,
  },
}

// ── What somebody may write who has read of more ────────────────────────────

const NO_AGE = 'the model knows adults only; hair color and manner: tired make somebody look older'
const NO_EXTRAS = 'there are no glasses, hats, scarves, bags or jewellery yet'
const NO_PRINT = 'cloth and skin have one color each so far'
const NO_BEARD = 'there are no beards yet'
const NO_KIND =
  'the kinds so far are shirt, sweater, jacket, coat, trousers, skirt, dress, shoes, boots, sandals and custom'
/** What the format is meant to have one day: who has read of it hears that it isn't a typing error. */
export const LATER: Record<string, string> = {
  ...{ age: NO_AGE, beard: NO_BEARD, moustache: NO_BEARD, stubble: NO_BEARD },
  ...{ glasses: NO_EXTRAS, hat: NO_EXTRAS, cap: NO_EXTRAS, scarf: NO_EXTRAS, bag: NO_EXTRAS, extras: NO_EXTRAS },
  ...{ jewellery: NO_EXTRAS, jewelry: NO_EXTRAS, earrings: NO_EXTRAS, watch: NO_EXTRAS, accessories: NO_EXTRAS },
  ...{ pattern: NO_PRINT, print: NO_PRINT, texture: NO_PRINT, stripes: NO_PRINT, logo: NO_PRINT },
  ...{ freckles: NO_PRINT, tattoo: NO_PRINT, makeup: NO_PRINT, wrinkles: NO_PRINT },
  ...{ gloves: NO_KIND, socks: NO_KIND, tie: NO_KIND, belt: NO_KIND, vest: NO_KIND },
  ...{ voice: 'people do not talk yet', children: NO_AGE },
}

const NO_WEIGHT = 'a body is given by measures, not by weight: write waist, chest or hip in metres under body'
const NO_ACTING = 'a file says who somebody is; what they do and feel is said in the film, with look(), feel() and go()'
const BUILD = 'body: { build: woman } or { build: man } leans the measures'
const HEIGHT = 'write body: { height: 1.68 }'
const INSEAM = 'the length of a leg is body.inseam, crotch to floor'
const WEAR_IT = 'it is called wear'
const MANNER = 'it is called manner'
/** Words for fields that have another name here, for the person itself and its body: what to write instead. */
export const INSTEAD: Record<string, string> = {
  ...{ gender: BUILD, sex: BUILD, weight: NO_WEIGHT, mass: NO_WEIGHT, bmi: NO_WEIGHT },
  ...{ size: HEIGHT, tall: HEIGHT, leg: INSEAM, legs: INSEAM, leglength: INSEAM },
  ...{ bust: 'it is called body.chest', belly: 'it is called body.waist', stomach: 'it is called body.waist' },
  ...{ clothes: WEAR_IT, clothing: WEAR_IT, outfit: WEAR_IT, garments: WEAR_IT },
  ...{ haircolor: 'write hair: { color: "#5a3825" }', eyecolor: 'write face: { eyes: { color: "#5b7f95" } }' },
  ...{ skincolor: 'write skin: { color: "#d9a07e" }', skintone: 'write skin: { color: "#d9a07e" }' },
  ...{ lips: 'the lips are face.mouth: { full: 1, color: "#b5524a" }', eyebrows: 'they are called face.brows' },
  ...{ mood: NO_ACTING, expression: NO_ACTING, pose: NO_ACTING, emotion: NO_ACTING, action: NO_ACTING },
  ...{ walk: MANNER, posture: MANNER, gait: MANNER },
}
/** The same for what is worn. */
export const WEAR_INSTEAD: Record<string, string> = {
  type: 'a garment says what it is with kind',
  name: 'a garment says what it is with kind',
  material: 'cloth has only a color so far: leave it out',
  size: 'how tight it is says fit, from 0 to 1',
}

/** Words for garments, with what to write for them. */
export const KIND_WORDS: Record<string, string> = {
  ...{ tshirt: 'shirt', tee: 'shirt', blouse: 'shirt', top: 'shirt', polo: 'shirt, neck: collar' },
  ...{ tanktop: 'shirt, sleeves: 0', longsleeve: 'shirt, sleeves: 1' },
  ...{ pullover: 'sweater', jumper: 'sweater', hoodie: 'sweater', cardigan: 'jacket, open: true' },
  ...{ turtleneck: 'sweater, neck: roll', blazer: 'jacket', suit: 'jacket' },
  ...{ trench: 'coat', trenchcoat: 'coat', overcoat: 'coat', parka: 'coat' },
  ...{
    sundress: 'dress, sleeves: 0',
    gown: 'dress, length: 1',
    maxidress: 'dress, length: 1',
    minidress: 'dress, length: 0.25',
  },
  ...{ pants: 'trousers', jeans: 'trousers', leggings: 'trousers, fit: 0', shorts: 'trousers, length: 0.35' },
  ...{ miniskirt: 'skirt, length: 0.3' },
  ...{ sneakers: 'shoes', trainers: 'shoes', loafers: 'shoes', slippers: 'shoes', heels: 'shoes, soleHeight: 0.06' },
  ...{ flipflops: 'sandals', wellies: 'boots, shaft: 0.9' },
}
