// People drawn by a program: what it gets, the one route to a figure, trying it out, and the guide for its writer.
import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import {
  buildFigure,
  checkPerson,
  describeFigure,
  type Draft,
  EXAMPLES,
  figureDice,
  type FigureFunction,
  figureGuide,
  type FigureOptions,
  type FigureProgram,
  GUIDE_PARTS,
  heardOf,
  JOINTS,
  type LookValues,
  nameOfProgram,
  needsModel,
  type Person,
  PERSON_SCHEMA,
  programOf,
  readPerson,
  rehearse,
  rollOf,
  runProgram,
  TEST_PEOPLE,
  tryProgram,
  usualValues,
} from '../src'
import { ACTED_SHAPES } from '../src/act'
import * as blocks from '../examples/figures/blocks.figure'
import * as pegs from '../examples/figures/pegs.figure'
import * as sticks from '../examples/figures/sticks.figure'
import { shownFile } from './format'

const root = resolve(import.meta.dir, '..')
const said = (given: unknown) => checkPerson(given).map(({ severity, message }) => `${severity}: ${message}`)

/** What a host does with its sandbox, here with a plain `import`. */
const programOfFile = (
  name: string,
  file: { default: unknown; options?: FigureOptions },
): FigureProgram & { options: FigureOptions } => ({
  name,
  options: file.options ?? {},
  make: (person, roll, values) =>
    (file.default as FigureFunction)(person, figureDice(roll), { ...usualValues(file.options), ...values } as never),
})
const PEGS = programOfFile('pegs', pegs)

// ── A look that is a file ───────────────────────────────────────────────────

test('a look can be a file, with values or without', () => {
  for (const look of [
    'blocks.figure.ts',
    './blocks.figure.ts',
    'figures/my kinds/blocks-2.figure.ts',
    { from: 'blocks.figure.ts' },
    { from: 'a/blocks.figure.ts', values: { edge: 0.3, trim: true, tint: '#c8553d' } },
  ]) {
    expect([look, said({ look })]).toEqual([look, []])
    expect(needsModel({ look } as Person)).toBe(false)
  }
  expect(programOf({ look: 'figures/blocks.figure.ts' })).toEqual({
    ...{ from: 'figures/blocks.figure.ts', name: 'blocks', values: {} },
  })
  expect(programOf({ look: { from: 'blocks.figure.ts', values: { edge: 0.3 } } })?.values).toEqual({ edge: 0.3 })
  for (const none of [null, undefined, {}, { look: 'natural' }, { look: 'puppet' }] as (Person | undefined)[]) {
    expect(programOf(none)).toBeUndefined()
  }
})

test('a file that is none, or fields that are not there, are told with what to write', () => {
  const look = (value: unknown) => said({ look: value })
  expect(look('blocks.ts')).toEqual([
    'error: look: a program that draws people is a file that ends in .figure.ts: write blocks.figure.ts',
  ])
  expect(look('blocks.figure.js')).toEqual([expect.stringContaining('write blocks.figure.ts')])
  // Where a path may lead is the host's to say: beside the text, above it or from a root, all are written right.
  for (const path of [
    '/styles/blocks.figure.ts',
    '../blocks.figure.ts',
    'a/../../blocks.figure.ts',
    './blocks.figure.ts',
  ]) {
    expect([path, look(path), look({ from: path })]).toEqual([path, [], []])
    expect(programOf({ look: path as 'a.figure.ts' })).toMatchObject({ from: path, name: 'blocks' })
  }
  for (const path of [
    'C:\\blocks.figure.ts',
    'a\\blocks.figure.ts',
    '//host/blocks.figure.ts',
    'a//blocks.figure.ts',
    'x:blocks.figure.ts',
  ])
    expect(look(path)).toEqual([
      expect.stringMatching(
        /^error: look must be a path of up to 200 signs written with \/, like styles\/blocks\.figure\.ts, .*, got "/,
      ),
    ])
  expect(look(`${'a/'.repeat(100)}blocks.figure.ts`)).toHaveLength(1)
  expect(look('.figure.ts')).toHaveLength(1)
  expect(look('robot')).toEqual([
    'error: look must be "natural", "puppet" or a program like blocks.figure.ts, got "robot"',
  ])
  expect(look(3)).toHaveLength(1)
  expect(look({})).toEqual([
    'error: look needs from, the file of a program: write look: { from: blocks.figure.ts, values: { edge: 0.3 } }',
  ])
  expect(look({ from: 'puppet' })).toEqual(['error: write look: puppet, without from: that is for a file'])
  expect(look({ from: 'blocks.figure.ts', edge: 0.3 })).toEqual([
    'error: look: no field is called "edge"; what the program is told goes into values: write look: { from: …, values: { edge: 0.3 } }',
  ])
  expect(look({ from: 'blocks.figure.ts', values: { edge: [1], tint: null, far: NaN } })).toEqual([
    'error: look.values.edge must be a text, a number, true or false, got [1]',
    'error: look.values.tint is empty: in YAML a # starts a comment, write a color in quotes',
    'error: look.values.far must be a text, a number, true or false, got NaN',
  ])
  expect(look({ from: 'blocks.figure.ts', values: [1] })).toHaveLength(1)
  expect(checkPerson({ look: { from: 'x.ts' } })[0]!.path).toEqual(['look', 'from'])
})

test('nothing of the body model is said about who a program draws, and the judge is not asked', () => {
  const person = {
    look: 'blocks.figure.ts',
    body: { height: 1.1, waist: 1.9 },
    wear: [{ kind: 'jacket', open: true }],
  }
  const judge = () => {
    throw new Error('asked')
  }
  expect(checkPerson(person, { judge }).map(({ kind }) => kind)).toEqual(['wear'])
  expect(() => buildFigure(readPerson({ ...person, name: 'Bo' }))).toThrow(
    /^Bo is drawn by a program, blocks\.figure\.ts, which formfolk does not run: .*runProgram\(program, person\)/,
  )
})

test('the schema has the file and its values', () => {
  const { anyOf } = (PERSON_SCHEMA as { properties: { look: { anyOf: { pattern: string }[] } } }).properties.look
  const file = new RegExp(anyOf[1]!.pattern)
  for (const fine of [
    'blocks.figure.ts',
    './a/b.figure.ts',
    'a..b.figure.ts',
    '/a.figure.ts',
    '../a.figure.ts',
    'a/../b.figure.ts',
  ])
    expect([fine, file.test(fine)]).toEqual([fine, true])
  for (const wrong of [
    'a.ts',
    '.figure.ts',
    'a/.figure.ts',
    'C:\\a.figure.ts',
    '//a/b.figure.ts',
    'a//b.figure.ts',
    'http://a/b.figure.ts',
  ])
    expect([wrong, file.test(wrong)]).toEqual([wrong, false])
})

test('no line break and no other sign that is none is in a path', () => {
  const file = new RegExp(
    (PERSON_SCHEMA as { properties: { look: { anyOf: { pattern: string }[] } } }).properties.look.anyOf[1]!.pattern,
  )
  for (const sign of ['\n', '\r', '\u2028', '\u2029', '\u0000', '\t', '\u0085']) {
    for (const path of [`a${sign}/../../evil.figure.ts`, `${sign}/../evil.figure.ts`, `ev${sign}il.figure.ts`]) {
      const [first, ...more] = said({ look: path })
      expect([path, more]).toEqual([path, []])
      expect(first).toMatch(/^error: look has a line break or another sign .* write \w+\.figure\.ts/)
      expect(said({ look: { from: path } })).toHaveLength(1)
      expect([path, file.test(path)]).toEqual([path, false])
      expect(programOf({ look: path as 'a.figure.ts' })).toBeUndefined()
    }
    expect(nameOfProgram(`a${sign}/../../evil.figure.ts`)).toBe('evil')
  }
  expect(file.test('a.figure.ts\n')).toBe(false)
  // What a URL would read as `..`.
  expect(said({ look: '%2e%2e/a.figure.ts' })).toHaveLength(1)
})

test('a look that is none is asked before it is checked: no program, and nothing is thrown', () => {
  const looks = [{}, { values: { edge: 1 } }, { from: 123 }, { from: null }, { from: 'a\\b.figure.ts' }, 3, [], true]
  for (const look of [...looks, 'robot', '//a.figure.ts', NaN]) {
    const person = { look } as unknown as Person
    expect([look, programOf(person), needsModel(person)]).toEqual([look, undefined, true])
  }
  for (const person of [3, 'text', [], null] as unknown as Person[]) {
    expect([programOf(person), needsModel(person)]).toEqual([undefined, true])
  }
  for (const values of [null, 3, 'x', [1], { a: null, b: [1], c: NaN }]) {
    const person = { look: { from: 'a.figure.ts', values } } as unknown as Person
    expect([values, programOf(person)?.values]).toEqual([values, {}])
  }
})

const RESERVED = ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty']
/** As a reader of JSON makes it: `__proto__` is a field of its own. */
const withField = (name: string, value: unknown) => JSON.parse(`{ ${JSON.stringify(name)}: ${JSON.stringify(value)} }`)

test('an option has no name that every object has', () => {
  for (const name of RESERVED) {
    const look = { from: 'a.figure.ts', values: { ...withField(name, 'x') } }
    expect(said({ look })).toEqual([
      `error: look.values.${name}: every object has something of that name, so no option is called that; leave it out`,
    ])
    expect(Object.keys(programOf({ look } as unknown as Person)!.values)).toEqual([])
    expect(Object.keys(usualValues(withField(name, { type: 'number', default: 1 })))).toEqual([])
  }
})

test('options that are none have no usual value', async () => {
  const options = {
    ...{ none: null, word: 'x', empty: {}, list: [1], broken: { type: 'number', default: NaN } },
    ...{ deep: { type: 'string', default: { a: 1 } }, edge: { type: 'number', default: 0.3 } },
    ...{ words: { type: 'string', enum: 3, default: 'a' }, any: { type: 'string', anyOf: [], default: 'b' } },
  } as unknown as FigureOptions
  expect(usualValues(options)).toEqual({ edge: 0.3, words: 'a', any: 'b' })
  for (const none of [null, 3, 'text', [null], undefined]) expect(usualValues(none as never)).toEqual({})
  const people = TEST_PEOPLE.slice(0, 1)
  const program: FigureProgram = { name: 'box', make: () => box }
  expect((await tryProgram(program, { options, people })).fine).toBe(true)
  expect((await tryProgram(program, { options: null as never, people })).fine).toBe(true)
  const seen: LookValues[] = []
  const hearing: FigureProgram = { name: 'box', make: (_, __, values) => (seen.push(values), box) }
  await tryProgram(hearing, { options: withField('__proto__', { type: 'boolean', default: true }), people })
  expect(seen.map((values) => Object.keys(values))).toEqual([[]])
})

// ── What a program gets ─────────────────────────────────────────────────────

test('a program hears every field of a person, and which of them the text says', () => {
  const all = heardOf({})
  expect(all).toMatchObject({ name: '', seed: 0, build: 'person', height: 1.71, manner: 'calm', given: [] })
  expect(all.face.nose).toEqual({ length: 0, width: 0, depth: 0 })
  expect(all.face.brows.color).toBe(all.hair.color)
  expect(all.face.mouth.color).toMatch(/^#[0-9a-f]{6}$/)
  expect(all.wear.map(({ kind }) => kind)).toEqual(['shirt', 'trousers', 'shoes'])
  const holes = (value: unknown, path = ''): string[] =>
    typeof value === 'object' && value !== null
      ? Object.entries(value).flatMap(([key, one]) => holes(one, `${path}.${key}`))
      : value === undefined || value === null || Number.isNaN(value)
        ? [path]
        : []
  // Everybody has the same fields, whatever their text says.
  const fields = (value: object): string => JSON.stringify(value, (_, one) => (typeof one === 'object' ? one : 0))
  for (const { who, person } of TEST_PEOPLE) {
    const heard = heardOf(person)
    expect([who, holes(heard)]).toEqual([who, []])
    const { wear: _wear, given: _given, ...rest } = heard
    const { wear: _usual, given: _none, ...usual } = all
    expect(new Set(fields(rest).match(/"\w+"/g))).toEqual(new Set(fields(usual).match(/"\w+"/g)))
    for (const garment of heard.wear) {
      expect(Object.keys(garment).length).toBe(
        garment.kind === 'custom'
          ? 5
          : garment.kind === 'dress'
            ? 9
            : 'soleColor' in garment
              ? 5
              : 'flare' in garment
                ? 6
                : 7,
      )
    }
  }
  const stout = heardOf({
    body: { waist: 1.2, seed: 3 },
    face: { eyes: { color: '#112233' } },
    wear: [],
    look: 'puppet',
  })
  expect(stout.body.waist).toBe(1.2)
  expect(stout.body.hip).toBeGreaterThan(all.body.hip + 0.1)
  expect(stout.given).toEqual(['body.waist', 'body.seed', 'face.eyes.color', 'wear'])
  // It is a copy: a program changes nobody.
  const person: Person = { hair: { style: 'bob' } }
  heardOf(person).hair.style = 'bun'
  expect(person.hair!.style).toBe('bob')
})

test('a field that is there and undefined is one that is left out', () => {
  const nothing = {
    ...{ name: undefined, seed: undefined, manner: undefined, look: undefined },
    body: { height: undefined, build: undefined, waist: undefined, seed: undefined },
    face: {
      ...{
        shape: { width: undefined },
        jaw: { chin: undefined },
        cheeks: { full: undefined },
        ears: { size: undefined },
      },
      ...{ nose: { width: undefined }, mouth: { color: undefined }, eyes: { color: undefined } },
      brows: { color: undefined },
    },
    ...{ style: { head: undefined }, skin: { color: undefined, blush: undefined } },
    hair: { style: undefined, color: undefined },
  } as unknown as Person
  expect(said(nothing)).toEqual([])
  expect(heardOf(nothing)).toEqual(heardOf({}))
  const kinds = ['shirt', 'sweater', 'jacket', 'trousers', 'skirt', 'shoes', 'boots', 'sandals'] as const
  for (const kind of kinds) {
    const all = ['color', 'fit', 'sleeves', 'length', 'neck', 'open', 'flare', 'soleColor', 'soleHeight', 'shaft']
    const garment = { kind, ...Object.fromEntries(all.map((key) => [key, undefined])) }
    const heard = heardOf({ wear: [garment] as Person['wear'] })
    expect(heard).toEqual(heardOf({ wear: [{ kind }] }))
    expect(Object.keys(heard.wear[0]!).sort()).toEqual(Object.keys(heardOf({ wear: [{ kind }] }).wear[0]!).sort())
  }
  expect(buildFigure({ ...nothing, look: 'puppet' })).toEqual(buildFigure({ look: 'puppet' }))
})

test('the usual measures are about those of the natural body', () => {
  // {}, a woman and a man as the body file grows them, as shares of their heights.
  const grown = { person: [0.617, 0.499, 0.612], woman: [0.606, 0.46, 0.649], man: [0.589, 0.466, 0.558] } as const
  for (const [build, shares] of Object.entries(grown)) {
    const { height, body } = heardOf({ body: { build: build as 'man' } })
    const own = [body.chest, body.waist, body.hip].map((girth) => girth / height)
    own.forEach((share, i) => expect(Math.abs(share - shares[i]!)).toBeLessThan(0.04))
  }
})

test('chance is by person, program and name', () => {
  const roll = rollOf({ seed: 7 }, 'blocks')
  expect(roll('ear')).toBe(rollOf({ seed: 7, name: 'Other' }, 'blocks')('ear'))
  const others = [rollOf({ seed: 8 }, 'blocks')('ear'), rollOf({ seed: 7 }, 'sticks')('ear'), roll('eye')]
  expect(new Set([roll('ear'), ...others, rollOf({ seed: 7, face: { seed: 1 } }, 'blocks')('ear')]).size).toBe(5)
  expect(rollOf({}, 'blocks')('ear')).toBe(rollOf({ seed: 0 }, 'blocks')('ear'))
  const dice = figureDice(roll)
  for (let i = 0; i < 200; i++) {
    expect(roll(`${i}`)).toBeWithin(0, 1)
    expect(dice.between(`${i}`, 2, 3)).toBeWithin(2, 3)
    expect([1, 2, 3]).toContain(dice.whole(`${i}`, 1, 3))
    expect(['a', 'b']).toContain(dice.pick(`${i}`, ['a', 'b']))
  }
  expect([dice.chance('x', 0), dice.chance('x', 1)]).toEqual([false, true])
})

// ── From a program to a figure ──────────────────────────────────────────────

const box: Draft = {
  ...{ id: 'box-1', height: 1.6 },
  head: { wide: 0.2, tall: 0.3, deep: 0.2, color: '#d9a07e' },
  parts: [{ name: 'skin', material: 'skin', forms: [] }],
}

test('one route from a person to a figure: heard, made, checked, built', async () => {
  const asked: unknown[] = []
  const program: FigureProgram = {
    name: 'box',
    make: async (person, _, values) => (asked.push(person.name, values), box),
  }
  const person: Person = { name: 'Bo', manner: 'proud', look: { from: 'box.figure.ts', values: { edge: 1 } } }
  const { figure, problems, draft } = await runProgram(program, person)
  expect(problems).toEqual([])
  expect([figure!.name, figure!.manner, figure!.model]).toEqual(['Bo', 'proud', 'box-1'])
  expect(draft).toBe(box)
  // In words: no measure of a trunk that is not there.
  expect(describeFigure(figure!)).toMatch(/^Bo, 1\.\d\d m tall/)
  expect(describeFigure(figure!)).not.toMatch(/\b0\.0 cm/)
  await runProgram(program, person, { edge: 2 })
  expect(asked).toEqual(['Bo', { edge: 1 }, 'Bo', { edge: 2 }])
})

test('a program that fails or gives nonsense: problems, and nothing is thrown', async () => {
  const run = async (make: () => unknown) => {
    const { figure, problems } = await runProgram({ name: 'box', make }, {})
    expect(figure).toBeUndefined()
    return problems
  }
  const failing = Object.assign(new Error('nose is not defined'), { line: 12 })
  expect(await run(() => Promise.reject(failing))).toEqual([
    { message: 'the program box failed in line 12: nose is not defined', severity: 'error', path: [], line: 12 },
  ])
  const thrown = () => {
    throw 'no'
  }
  expect((await run(thrown))[0]).toEqual({ message: 'the program box failed: no', severity: 'error', path: [] })
  expect((await run(() => undefined))[0]!.message).toMatch(/gave nothing: its function has to return the draft/)
  expect((await run(() => ({ ...box, height: 160 })))[0]!.path).toEqual(['height'])
  expect((await run(() => 7))[0]!.message).toMatch(/^a draft must be fields/)
})

test('whatever a program gives or throws, it is a problem and nothing escapes', async () => {
  const run = (make: () => unknown, person: Person = {}) => runProgram({ name: 'box', make }, person)
  const bare = Object.create(null)
  const mean = {
    get message() {
      throw new Error('twice')
    },
    toString() {
      throw new Error('again')
    },
  }
  const gone = Proxy.revocable({}, {})
  gone.revoke()
  for (const thrown of [bare, mean, gone.proxy, undefined, null, Symbol('no'), { line: NaN }]) {
    const { problems } = await run(() => {
      throw thrown
    })
    expect(problems).toHaveLength(1)
    expect(problems[0]!.message).toMatch(/^the program box failed: ./)
  }
  let deep: unknown = 1
  for (let i = 0; i < 20_000; i++) deep = [deep]
  let wide: unknown = 1
  for (let i = 0; i < 60; i++) wide = [wide, wide]
  const loop: unknown[] = []
  loop.push(loop, loop)
  const trap = {
    ...box,
    get height(): number {
      throw new Error('boom')
    },
  }
  const long = new Array(10_000_000).fill(0)
  for (const given of [deep, wide, loop, trap, gone.proxy, bare, { parts: long }, { ...box, height: deep }]) {
    expect((await run(() => given)).problems.length).toBeWithin(1, 20)
  }
  expect((await run(() => trap)).problems[0]!.message).toMatch(/^the draft can not be read: boom/)
  // A person that is none is not the fault of the program.
  expect((await run(() => box, { wear: [{ kind: 'hat' }] } as never)).problems[0]!.message).toMatch(
    /^the person can not be heard .*checkPerson/,
  )
  for (const look of [3, {}, { from: 1 }]) {
    expect((await run(() => box, { look } as never)).problems).toEqual([])
  }
})

test('a figure that breaks when it acts is told', async () => {
  const { figure } = await runProgram({ name: 'box', make: () => box }, {})
  expect(rehearse(figure!)).toEqual([])
  const measures = { ...figure!.measures, thigh: NaN }
  expect(rehearse({ ...figure!, measures })[0]!.message).toMatch(
    /^acting breaks at second \d\.\d: the turn of \w+ is no number/,
  )
  const { joints } = figure!.skeleton
  const without = { ...figure!, skeleton: { ...figure!.skeleton, joints: joints.slice(1) } }
  expect(rehearse(without)[0]!.message).toMatch(/^it can not act: /)
})

// ── Trying it out ───────────────────────────────────────────────────────────

test('there are sixteen people to try a program on, the examples first, each valid', () => {
  expect(TEST_PEOPLE).toHaveLength(16)
  expect(TEST_PEOPLE.slice(0, 9).map(({ person }) => person)).toEqual(
    EXAMPLES.map(({ text }) => readPerson(Bun.YAML.parse(text))),
  )
  for (const { who, person } of TEST_PEOPLE)
    expect([who, said(person).filter((one) => one.startsWith('error'))]).toEqual([who, []])
  expect(new Set(TEST_PEOPLE.map(({ who }) => who)).size).toBe(16)
  expect(Math.max(...TEST_PEOPLE.map(({ person }) => person.wear?.length ?? 0))).toBe(5)
})

test('the small program of the guide draws everybody, at both ends of its options', async () => {
  const everybody = await tryProgram(PEGS, { options: PEGS.options, ends: false })
  expect(everybody.text).toMatch(/^pegs: 16 people, nothing to fix; up to \d+ ms/)
  expect(everybody.fine).toBe(true)
  expect(everybody.runs.filter(({ figure }) => figure)).toHaveLength(16)
  const ends = await tryProgram(PEGS, { options: PEGS.options, people: TEST_PEOPLE.slice(-4) })
  expect(ends.text).toMatch(/^pegs: 4 people, 16 figures with every option at its ends, nothing to fix; up to \d+ ms/)
  expect(ends.runs.every(({ draft }) => draft)).toBe(true)
}, 60_000)

test('the two large examples draw everybody too, and stay small', async () => {
  for (const [program, most] of [
    [programOfFile('blocks', blocks), 8000],
    [programOfFile('sticks', sticks), 18_000],
  ] as const) {
    const { options, name } = program
    const everybody = await tryProgram(program, { options, ends: false })
    expect(everybody.text).toMatch(new RegExp(`^${name}: 16 people, nothing to fix; `))
    expect(Math.max(...everybody.runs.map(({ vertices }) => vertices))).toBeLessThan(most)
    const ends = await tryProgram(program, { options, people: TEST_PEOPLE.slice(-3) })
    expect(ends.text).toMatch(
      new RegExp(`^${name}: 3 people, 18 figures with every option at its ends, nothing to fix; `),
    )
  }
}, 120_000)

test('a trial says what is wrong once, with who has it and at which option', async () => {
  const options = {
    wide: { type: 'number', minimum: 0, maximum: 1, default: 0.5 },
    cut: { type: 'string', enum: ['plain', 'fancy'], default: 'plain' },
  } as const
  const people = TEST_PEOPLE.slice(0, 6)
  const program: FigureProgram = {
    name: 'box',
    make: (_, __, { wide, cut }) => {
      if (cut === 'fancy') throw new Error('no such cut')
      return { ...box, head: { ...box.head, wide } }
    },
  }
  const trial = await tryProgram(program, { options, people })
  expect(trial.fine).toBe(false)
  expect(trial.runs).toHaveLength(24)
  expect(trial.text.split('\n')).toEqual([
    expect.stringMatching(/^- Anna \(wide: 0\), Bruno \(wide: 0\), Carla \(wide: 0\) and 3 more: head\.wide must be /),
    expect.stringMatching(/^- Anna \(cut: fancy\), .* and 3 more: the program box failed.*: no such cut$/),
    expect.stringMatching(/^box: 6 people, 24 figures .*, 12 with something to fix; up to \d+ ms/),
  ])
  expect((await tryProgram(program, { options, people, ends: false })).fine).toBe(true)
}, 60_000)

test('a figure that breaks when it acts is in no picture', async () => {
  // An actor makes a text of the name, and this one can not be made one.
  const nameless = { who: 'Nameless', about: '', person: { name: Object.create(null) } as Person }
  const people = [TEST_PEOPLE[0]!, nameless]
  const { runs, fine } = await tryProgram({ name: 'box', make: () => box }, { people })
  expect(fine).toBe(false)
  expect(runs.map((one) => ['draft' in one, 'figure' in one])).toEqual([
    [true, true],
    [false, false],
  ])
  expect(runs[1]!.problems[0]!.message).toMatch(/^it can not act: /)
})

// ── The guide ───────────────────────────────────────────────────────────────

test('docs/figures.md is the guide, and it shows the types as they are', async () => {
  // Else: bun scripts/format.ts
  expect(await Bun.file(`${root}/src/program/shown.ts`).text()).toBe(await shownFile(root))
  const guide = figureGuide()
  expect(await Bun.file(`${root}/docs/figures.md`).text()).toBe(guide)
  expect(guide.length).toBeLessThan(40_000)
  expect(GUIDE_PARTS.map((part) => figureGuide(part)).join('\n')).toBe(guide)
  const names = figureGuide('names')
  for (const shape of ACTED_SHAPES) expect(names).toContain(shape.replace(/_[lr]$/, ''))
  for (const joint of JOINTS.filter((name) => !name.includes('_hand_'))) expect(names).toContain(joint)
  expect(guide).not.toMatch(/undefined|\[object/)
})
