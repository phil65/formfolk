import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { checkPerson, EXAMPLES, type JsonSchema, PERSON_SCHEMA, personGuide, readPerson } from '../src/person'
import { hairOf, seedOf, USUAL, wearOf } from '../src/person'
import { exampleFiles, examplesFile } from './format'

const root = resolve(import.meta.dir, '..')
const parsed = (text: string): unknown => Bun.YAML.parse(text)

/** What a value breaks of a schema, as far as ours go. */
function broken(value: unknown, schema: JsonSchema, at = 'person'): string[] {
  const { type, properties, required, additionalProperties, items, anyOf, minimum, maximum, pattern, maxLength } =
    schema
  const wrong = (what: string) => [`${at}: ${what}`]
  if ('const' in schema && value !== schema.const) return wrong('const')
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return wrong('enum')
  if (Array.isArray(anyOf)) {
    const tries = anyOf.map((one) => broken(value, one as JsonSchema, at))
    return tries.some((list) => !list.length) ? [] : tries.flat()
  }
  if (type === 'number' && typeof value !== 'number') return wrong('number')
  if (type === 'integer' && !Number.isInteger(value)) return wrong('integer')
  if (type === 'boolean' && typeof value !== 'boolean') return wrong('boolean')
  if (type === 'string' && typeof value !== 'string') return wrong('string')
  if (typeof minimum === 'number' && (value as number) < minimum) return wrong('minimum')
  if (typeof maximum === 'number' && (value as number) > maximum) return wrong('maximum')
  if (typeof pattern === 'string' && !new RegExp(pattern).test(value as string)) return wrong('pattern')
  if (typeof maxLength === 'number' && (value as string).length > maxLength) return wrong('maxLength')
  if (type === 'array') {
    if (!Array.isArray(value)) return wrong('array')
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) return wrong('maxItems')
    return value.flatMap((one, i) => broken(one, (items ?? {}) as JsonSchema, `${at}[${i}]`))
  }
  if (type !== 'object') return []
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return wrong('object')
  if (typeof schema.maxProperties === 'number' && Object.keys(value).length > schema.maxProperties)
    return wrong('maxProperties')
  const fields = (properties ?? {}) as Record<string, JsonSchema>
  return [
    ...((required ?? []) as string[]).flatMap((key) => (key in value ? [] : wrong(`needs ${key}`))),
    ...Object.entries(value).flatMap(([key, one]) => {
      if (fields[key]) return broken(one, fields[key], `${at}.${key}`)
      return additionalProperties === false ? wrong(`unknown ${key}`) : []
    }),
  ]
}

test('there are nine people, one of them a puppet, each valid, without a warning, and no two alike', () => {
  expect(EXAMPLES.map(({ name }) => name)).toEqual([
    'anna',
    'bruno',
    'carla',
    'gus',
    'lotte',
    'mei',
    'pip',
    'stranger',
    'walter',
  ])
  for (const { file, text, about } of EXAMPLES) {
    expect([file, checkPerson(parsed(text))]).toEqual([file, []])
    expect(text.startsWith(`# ${about}\n`)).toBe(true)
    expect(about.length).toBeGreaterThan(20)
  }
  const people = EXAMPLES.map(({ text }) => JSON.stringify(readPerson(parsed(text))))
  expect(new Set(people).size).toBe(people.length)
})

test('the examples use the whole format between them', () => {
  const all = EXAMPLES.map(({ text }) => readPerson(parsed(text)))
  const kinds = new Set(all.flatMap(({ wear = [] }) => wear.map(({ kind }) => kind)))
  expect([...kinds].toSorted()).toEqual([
    'boots',
    'jacket',
    'sandals',
    'shirt',
    'shoes',
    'skirt',
    'sweater',
    'trousers',
  ])
  expect(new Set(all.map(({ hair }) => hair?.style)).size).toBeGreaterThanOrEqual(7)
  expect(all.filter(({ style }) => style).length).toBe(2)
  expect(all.filter(({ look }) => look === 'puppet').length).toBe(1)
  expect(all.filter((person) => JSON.stringify(person) === '{"seed":7}').length).toBe(1)
  expect(new Set(all.map(({ manner }) => manner ?? 'calm'))).toEqual(new Set(['calm', 'lively', 'tired', 'proud']))
})

test('the schema takes what the check takes', () => {
  for (const { file, text } of EXAMPLES) expect([file, broken(parsed(text), PERSON_SCHEMA)]).toEqual([file, []])
  expect(broken({}, PERSON_SCHEMA)).toEqual([])
  const hat = {
    wear: [
      { kind: 'shirt', color: '#c8553d' },
      { kind: 'boots', shaft: 1 },
    ],
    hair: { style: 'bun' },
  }
  expect(broken(hat, PERSON_SCHEMA)).toEqual([])
})

test('the schema refuses what the check refuses, as far as a schema can', () => {
  const wrong: unknown[] = [
    { body: { height: 168 } },
    { skin: { color: null } },
    { hair: { style: 'ponytails' } },
    { wear: [{ kind: 'gloves' }] },
    { wear: [{ kind: 'trousers', sleeves: 1 }] },
    { wear: [{ kind: 'shirt', open: true }] },
    { wear: [{ kind: 'shoes', shaft: 0.5 }] },
    {
      look: {
        from: 'blocks.figure.ts',
        values: Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`k${i}`, i])),
      },
    },
    { wear: 'shirt' },
    { version: 1 },
    { age: 70 },
    { face: { nose: { width: 5 } } },
    { style: { head: 3 } },
    { look: 'cartoon' },
    { seed: 1.5 },
  ]
  for (const one of wrong) {
    expect([one, checkPerson(one).some(({ severity }) => severity === 'error')]).toEqual([one, true])
    expect([one, broken(one, PERSON_SCHEMA).length > 0]).toEqual([one, true])
  }
})

test('the schema says what each field means, and nobody changes it', () => {
  const { properties } = PERSON_SCHEMA as { properties: Record<string, JsonSchema> }
  expect(Object.keys(properties)).toEqual([
    'version',
    'name',
    'seed',
    'look',
    'body',
    'face',
    'style',
    'skin',
    'hair',
    'wear',
    'manner',
  ])
  expect(properties.manner!.description).toBe('How they walk and stand. Left out: calm.')
  expect((properties.hair as { required?: string[] }).required).toBeUndefined()
  expect(Object.isFrozen(properties.body)).toBe(true)
  expect(JSON.parse(JSON.stringify(PERSON_SCHEMA))).toEqual(PERSON_SCHEMA)
})

test('the examples in the package are those in examples/', async () => {
  // Else: bun scripts/format.ts
  expect(await Bun.file(`${root}/src/person/examples.ts`).text()).toBe(examplesFile(await exampleFiles(root)))
})

test('docs/format.md is the guide, and short enough for a skill', async () => {
  // Else: bun scripts/format.ts
  const guide = personGuide()
  expect(await Bun.file(`${root}/docs/format.md`).text()).toBe(guide)
  expect(guide.length).toBeLessThan(15_000)
  expect(guide).toContain('| `height` | Standing, without shoes. | 1 to 2.4 m | follows from the others |')
  expect(guide).toContain('| `body: { height: 168 }` | body.height is 168 m: measures are in metres, write 1.68 |')
  expect(guide).toContain('seed: 7')
  expect(guide).not.toContain('| fine |')
})

test('what a person has who says nothing', () => {
  expect(wearOf({}).map(({ kind }) => kind)).toEqual(['shirt', 'trousers', 'shoes'])
  expect(wearOf({ wear: [] })).toEqual([])
  expect(wearOf({})).not.toBe(wearOf({}))
  expect(hairOf({})).toEqual({ style: 'crop' })
  expect(hairOf({ hair: { style: 'bald' } })).toEqual({ style: 'bald' })
  expect(seedOf({ seed: 7 }, 'body')).toBe(7)
  expect(seedOf({ seed: 7, face: { seed: 0 } }, 'face')).toBe(0)
  expect(seedOf({}, 'body')).toBeUndefined()
  expect(checkPerson({ wear: [...USUAL.wear], hair: { ...USUAL.hair }, skin: { ...USUAL.skin } })).toEqual([])
})
