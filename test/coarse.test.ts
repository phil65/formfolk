import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { createActor } from '../src/act'
import { buildFigure, type Figure, packFigure, unpackFigure } from '../src/figure'
import { judge, readModel } from '../src/model'
import { checkPerson, type Person } from '../src/person'
import { model } from './body'

const coarse = await readModel(
  new Uint8Array(await Bun.file(resolve(import.meta.dir, '../data/body-coarse.bin')).arrayBuffer()),
)
const anna: Person = {
  name: 'Anna',
  body: { build: 'woman', height: 1.68, waist: 0.74 },
  hair: { style: 'bob' },
  wear: [{ kind: 'shirt' }, { kind: 'skirt' }, { kind: 'jacket' }, { kind: 'boots' }],
}
const vertices = (figure: Figure) => figure.parts.reduce((sum, part) => sum + part.positions.length / 3, 0)

test('the coarse body is a body of its own with fewer than half the vertices', () => {
  expect(coarse.id).not.toBe(model.id)
  const [fine, rough] = [
    buildFigure({ wear: [], hair: { style: 'bald' } }, model),
    buildFigure({ wear: [], hair: { style: 'bald' } }, coarse),
  ]
  expect(rough.parts[0]!.positions.length / 3).toBeLessThan(7000)
  expect(vertices(rough)).toBeLessThan(vertices(fine) * 0.45)
  // The face still moves: every shape that moves the fine skin moves the coarse one.
  expect(rough.parts[0]!.shapes.map(({ shape }) => shape)).toEqual(fine.parts[0]!.shapes.map(({ shape }) => shape))
})

test('the same person grows from it, dressed, with the measures they gave', () => {
  const [fine, rough] = [buildFigure(anna, model), buildFigure(anna, coarse)]
  expect(rough.parts.map((part) => part.name)).toEqual(fine.parts.map((part) => part.name))
  expect(vertices(rough)).toBeLessThan(vertices(fine) * 0.65)
  expect(rough.measures.height).toBeCloseTo(1.68, 3)
  expect(rough.measures.waist).toBeCloseTo(0.74, 3)
  // What was not given comes out close; chest and underbust are cut two centimetres lower on the coarse body.
  for (const name of ['hip', 'thigh', 'inseam', 'arm', 'shoulders', 'neck', 'eyeHeight'] as const)
    expect(Math.abs(rough.measures[name] - fine.measures[name]), name).toBeLessThan(0.006)
  expect(rough.skeleton.joints.map(({ name }) => name)).toEqual(fine.skeleton.joints.map(({ name }) => name))
  for (const part of rough.parts) {
    const count = part.positions.length / 3
    for (const v of part.index) expect(v).toBeLessThan(count)
    for (let v = 0; v < count; v += 97) {
      const sum = part.weights[v * 4]! + part.weights[v * 4 + 1]! + part.weights[v * 4 + 2]! + part.weights[v * 4 + 3]!
      expect(sum, part.name).toBe(255)
    }
    expect(part.positions.every(Number.isFinite), part.name).toBe(true)
  }
})

test('it is judged, packed and told like the other', () => {
  expect(checkPerson(anna, { judge: judge(coarse) })).toEqual([])
  expect(checkPerson({ body: { height: 2.4 } }, { judge: judge(coarse) })[0]!.message).toMatch(/height/)
  const figure = buildFigure(anna, coarse)
  const back = unpackFigure(packFigure(figure))
  expect(back.model).toBe(coarse.id)
  expect(packFigure(figure).length).toBeLessThan(packFigure(buildFigure(anna, model)).length * 0.65)
  const actor = createActor(back)
  actor.go({ at: 0, to: [0, 0, 2] })
  expect(actor.poseAt(1).turns.every(Number.isFinite)).toBe(true)
})
