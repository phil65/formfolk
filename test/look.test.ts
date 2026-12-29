// `look` in a person's text: which figure somebody becomes, through the same calls for both.
import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { parse } from 'yaml'
import {
  buildFigure,
  buildPuppet,
  checkPerson,
  describeFigure,
  EXAMPLES,
  judge,
  needsModel,
  packFigure,
  packShapes,
  type Person,
  PUPPET,
  readModel,
  readPerson,
  unpackFigure,
} from '../src'

/** The smaller body: what is asked here is the same with both. */
const model = await readModel(
  new Uint8Array(await Bun.file(resolve(import.meta.dir, '../data/body-coarse.bin')).arrayBuffer()),
)
const people = EXAMPLES.map(({ text }) => readPerson(parse(text)))
const lotte = people.find(({ name }) => name === 'Lotte')!
const anna = people.find(({ name }) => name === 'Anna')!
const said = (given: unknown) => checkPerson(given).map(({ severity, message }) => `${severity}: ${message}`)

test('a look is natural or puppet, and another word is told so', () => {
  expect(said({ look: 'natural' })).toEqual([])
  expect(said({ look: 'puppet' })).toEqual([])
  expect(said({ look: 'puppets' })).toEqual([
    'error: look: there is no "puppets"; did you mean "puppet"? There are "natural", "puppet"',
  ])
  expect(said({ look: 'robot' })).toEqual([
    'error: look must be "natural", "puppet" or a program like blocks.figure.ts, got "robot"',
  ])
  expect(said({ style: 'puppet' })[0]).toMatch(/^error: style has fields of its own .* write look: puppet$/)
})

test('every example builds through the one entry', () => {
  for (const person of people) {
    const figure = buildFigure(person, model)
    expect(figure.model, person.name).toBe(needsModel(person) ? model.id : PUPPET)
    expect(figure.name).toBe(person.name)
  }
}, 20_000)

test('a puppet needs no model, and one that is there changes nothing', () => {
  expect(needsModel(lotte)).toBe(false)
  const alone = buildFigure(lotte)
  expect(alone).toEqual(buildPuppet(lotte))
  expect(buildFigure(lotte, model)).toEqual(alone)
  // Whatever the text says.
  expect(buildPuppet({ ...lotte, look: 'natural' })).toEqual(alone)
})

test('a natural person without a model: an error that says what to hand in', () => {
  for (const person of [{}, anna, { look: 'natural' }] satisfies Person[]) expect(needsModel(person)).toBe(true)
  // An empty file is no person yet: it is read with the body at hand, and `readPerson` says what is wrong.
  expect(needsModel(null)).toBe(true)
  expect(needsModel(undefined)).toBe(true)
  expect(() => buildFigure(anna)).toThrow(/^Anna grows from the body file: .*readModel.*body\.bin.*look: puppet/)
  expect(() => buildFigure({})).toThrow(/^This person grows from the body file/)
})

test('a puppet hears what does not show on it, and nothing of real bodies', () => {
  const person: Person = {
    body: { height: 1.2, waist: 1.5, inseam: 0.45, neck: 0.4 },
    face: { nose: { width: 3, length: 3, depth: -3 }, jaw: { width: 3, height: 3 }, eyes: { size: 3, apart: 3 } },
    wear: [{ kind: 'jacket', open: true }],
  }
  const natural = checkPerson(person, { judge: judge(model) }).map(({ path }) => path.join('.'))
  expect(natural).toContain('body.height')
  expect(natural.some((path) => path.startsWith('face.'))).toBe(true)
  let asked = 0
  const puppet = checkPerson({ ...person, look: 'puppet' }, { judge: (given) => (asked++, judge(model)(given)) })
  expect(puppet.map(({ path }) => path.join('.'))).toEqual(['body.neck', 'wear.0.open'])
  expect(puppet[0]!.message).toBe('body.neck does not show on a puppet: its head sits on its shoulders')
  expect(asked).toBe(0)
  expect(checkPerson({ ...person, look: 'puppet' })).toEqual(puppet)
  // What is an error stays one.
  expect(checkPerson({ look: 'puppet', body: { height: 168 } })[0]!.severity).toBe('error')
})

test('faces packed once: natural people share them, a puppet is the same bytes with and without', () => {
  const shapes = packShapes(buildFigure({}, model))
  const [person, puppet] = [buildFigure(anna, model), buildFigure(lotte)]
  const light = packFigure(person, { shapes })
  expect(light.length).toBeLessThan(packFigure(person).length)
  expect(packFigure(unpackFigure(light, shapes))).toEqual(packFigure(person))
  const own = packFigure(puppet)
  expect(packFigure(puppet, { shapes })).toEqual(own)
  expect(unpackFigure(own, shapes)).toEqual(unpackFigure(own))
  expect(unpackFigure(own).parts.some((part) => part.shapes.length > 0)).toBe(true)
  // The other way round, faces from a puppet: nothing to share, and nothing lost.
  expect(packFigure(person, { shapes: packShapes(puppet) })).toEqual(packFigure(person))
})

test('a puppet in words: that it is one, and only measures it has', () => {
  const words = describeFigure(buildFigure(lotte))
  expect(words).toMatch(/^Lotte, a puppet, 1\.58 m tall, eyes at 1\.\d\d m, on soles of 2\.5 cm; walks lively\.\n/)
  expect(words).toContain('Its own measures, not those of the text: chest ')
  expect(words).not.toMatch(/neck|underbust/)
  expect(describeFigure(buildFigure({ look: 'puppet', wear: [] }))).toMatch(/^A puppet, 1\.71 m tall.*barefoot/)
  expect(describeFigure(unpackFigure(packFigure(buildFigure(lotte))))).toBe(words)
  expect(describeFigure(buildFigure(anna, model))).toMatch(/^Anna, 1\.68 m tall[^\n]*\nMeasures: chest .*neck/)
})
