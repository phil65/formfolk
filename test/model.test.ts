import { expect, test } from 'bun:test'
import { gzipSync } from 'node:zlib'
import { FACE_FIELDS, grownOf, JOINTS, judge, readModel, SHAPES, SKINNING_JOINTS } from '../src/model'
import { MEASURES } from '../src/model/names'
import { placed, pointOf } from '../src/model/points'
import { dataOf } from '../src/model/read'
import { solveBody, solveFace } from '../src/model/solve'
import { type Body, checkPerson, chance, type Person, pick, whole } from '../src/person'
import { bodyBytes, model } from './body'

const data = dataOf(model)
const judged = (person: Person) => checkPerson(person, { judge: judge(model) })

test('the file is small, and what is no body says what to hand in', async () => {
  expect(bodyBytes.length).toBeLessThan(3_000_000)
  expect(model.id).toMatch(/^gnm4-[0-9a-f]{10}$/)
  await expect(readModel(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).rejects.toThrow(/not a formfolk body.*body\.bin/)
  const raw = new Uint8Array(
    await new Response(new Blob([bodyBytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  )
  await expect(readModel(gzipSync(raw.subarray(0, 4000)))).rejects.toThrow(/cut off.*load body\.bin again/)
  expect((await readModel(raw)).id).toBe(model.id)
})

test('the names in the code are those of the file', () => {
  expect(data.jointNames).toEqual([...JOINTS])
  expect(data.skinning.names).toEqual([...SKINNING_JOINTS])
  expect(data.shapeNames).toEqual([...SHAPES])
  expect(Object.keys(data.measures)).toEqual([...MEASURES])
  expect(Object.keys(data.fields)).toEqual([...FACE_FIELDS])
  expect([JOINTS.length, SKINNING_JOINTS.length, SHAPES.length]).toEqual([64, 88, 68])
})

test('who says nothing is the average person', () => {
  const { measures, largest } = solveBody(data)
  expect(largest).toBe(0)
  const rounded = Object.fromEntries(MEASURES.map((name) => [name, Math.round(measures[name] * 100) / 100]))
  expect(rounded).toEqual({
    ...{ height: 1.71, chest: 1.05, underbust: 0.95, waist: 0.85, hip: 1.05, neck: 0.4 },
    ...{ shoulders: 0.45, upperArm: 0.3, thigh: 0.6, arm: 0.51, inseam: 0.77 },
  })
})

test('forty people get the measures they give, to a millimetre', () => {
  let worst = 0
  for (let i = 0; i < 40; i++) {
    // Somebody the model knows, and some of their measures on a tape.
    const somebody = solveBody(data, {}, 1000 + i).measures
    const body: Body = { build: pick(['woman', 'man', 'person'] as const, 'build', i) }
    const count = whole(1, 6, 'count', i)
    const names = [...MEASURES].sort((a, b) => chance('order', i, a) - chance('order', i, b)).slice(0, count)
    for (const name of names) body[name] = Math.round(somebody[name] * 1000) / 1000
    const solved = solveBody(data, body, i)
    for (const name of names) expect(Math.abs(solved.measures[name] - body[name]!), `${i}: ${name}`).toBeLessThan(1e-3)
    expect(solved.amounts.every(Number.isFinite)).toBe(true)
    expect(solved.largest, `person ${i}`).toBeLessThan(3.5)
    worst = Math.max(worst, solved.misfit)
  }
  expect(worst).toBeLessThan(5e-4)
})

test('a build leans, a measure wins', () => {
  const woman = solveBody(data, { build: 'woman' }).measures
  const man = solveBody(data, { build: 'man' }).measures
  expect(woman.height).toBeLessThan(man.height - 0.08)
  expect(woman.shoulders).toBeLessThan(man.shoulders - 0.04)
  expect(woman.hip).toBeGreaterThan(man.hip + 0.04)
  expect(woman.waist).toBeLessThan(man.waist - 0.05)
  expect(woman.hip / woman.waist).toBeGreaterThan(man.hip / man.waist + 0.15)
  expect(solveBody(data, { build: 'woman', height: 1.9 }).measures.height).toBeCloseTo(1.9, 4)
  // Nobody is in between by accident: who says nothing is still the average person.
  expect(solveBody(data, { build: 'person' }).largest).toBe(0)
})

/** How far the breast stands out in front of the trunk below it, in metres: what no tape around the chest says. */
function bust(body: Body, seed?: number): number {
  const { modes, amounts } = solveBody(data, body, seed)
  const at = data.positions
  const level = at[(data.measures.chest as { points: number[][] }).points[0]![0]! * 3 + 1]!
  const torso = data.limbNames.indexOf('torso')
  const skin = data.parts.find((part) => part.name === 'skin')!
  const front = (from: number, to: number) => {
    const points = []
    for (let v = skin.start; v < skin.start + skin.count; v++) {
      const [x, y, z] = [at[v * 3]!, at[v * 3 + 1]!, at[v * 3 + 2]!]
      if (data.limb[v] === torso && z > 0 && x > 0.05 && x < 0.12 && y > level + from && y < level + to)
        points.push(pointOf(data, [['vertex', v, 1]], modes))
    }
    return placed(points, amounts).reduce((most, value, i) => (i % 3 === 2 ? Math.max(most, value) : most), -1)
  }
  return front(-0.09, 0.03) - front(-0.17, -0.12)
}

test('a woman has a bust and a man has none, whatever the seed', () => {
  expect(bust({ build: 'woman' })).toBeGreaterThan(0.03)
  expect(bust({ build: 'man' })).toBeLessThan(-0.015)
  expect(Math.abs(bust({}))).toBeLessThan(0.015)
  for (let seed = 1; seed <= 20; seed++) {
    expect(bust({ build: 'woman' }, seed), `woman ${seed}`).toBeGreaterThan(0.005)
    expect(bust({ build: 'man' }, seed), `man ${seed}`).toBeLessThan(-0.005)
  }
  // With measures too: a heavy man, a slight woman.
  expect(bust({ build: 'man', waist: 1.1 })).toBeLessThan(0)
  expect(bust({ build: 'woman', height: 1.6, waist: 0.66 })).toBeGreaterThan(0.02)
})

test('a measure moves a woman or a man from where they stand, not from the average person', () => {
  // A tall woman is a woman grown, with the legs and arms of her height: the bones that make people tall do it.
  const tall = solveBody(data, { build: 'woman', height: 1.9 })
  expect(tall.measures.inseam).toBeGreaterThan(0.85)
  expect(tall.measures.hip / tall.measures.waist).toBeGreaterThan(1.35)
  expect(tall.largest).toBeLessThan(2)
  // The judge counts from there too: a man of 1.98 m is as rare as a woman of 1.83 m.
  expect(judged({ body: { build: 'man', height: 1.98 } })).toEqual([])
  expect(judged({ body: { build: 'woman', height: 1.83 } })).toEqual([])
  expect(judged({ body: { build: 'woman', height: 2 } })[0]?.message).toMatch(/^body\.height 2 is far from the people/)
})

test('a seed is another body with the same measures', () => {
  const one = solveBody(data, { height: 1.8, waist: 0.9 }, 1)
  const two = solveBody(data, { height: 1.8, waist: 0.9 }, 2)
  expect(one.measures.height).toBeCloseTo(1.8, 4)
  expect(two.measures.waist).toBeCloseTo(0.9, 4)
  expect(Math.abs(one.measures.hip - two.measures.hip)).toBeGreaterThan(0.005)
  expect(solveBody(data, { height: 1.8, waist: 0.9 }, 1).amounts).toEqual(one.amounts)
})

test('the fields of a face come out as written', () => {
  const face = { nose: { width: 2, length: -1 }, jaw: { width: 1.5 }, eyes: { apart: -2 } }
  const { fields } = solveFace(data, face)
  expect(fields['nose.width']).toBeCloseTo(2, 2)
  expect(fields['nose.length']).toBeCloseTo(-1, 2)
  expect(fields['jaw.width']).toBeCloseTo(1.5, 2)
  expect(fields['eyes.apart']).toBeCloseTo(-2, 2)
  expect(solveFace(data).largest).toBe(0)
  expect(solveFace(data, {}, { seed: 4 }).largest).toBeGreaterThan(1)
  expect(solveFace(data, face, { seed: 4, plain: 1 }).largest).toBe(0)
  const half = solveFace(data, face, { plain: 0.5 }).fields
  expect(half['nose.width']).toBeCloseTo(1, 2)
})

test('what grew is told for the fields a text leaves out', () => {
  const grown = grownOf(model, { body: { height: 1.8 }, face: { nose: { width: 2 } } })
  expect(grown.body.height).toBeCloseTo(1.8, 4)
  expect(grown.body.inseam).toBeGreaterThan(0.77)
  expect(grown.face['nose.width']).toBeCloseTo(2, 2)
})

test('the model says nothing about people it knows', () => {
  for (const person of [
    {},
    { body: { build: 'woman', height: 1.65, chest: 0.86, waist: 0.7, hip: 1.06 } },
    { body: { height: 1.92, chest: 1.08, waist: 0.86 } },
    { body: { height: 1.75, waist: 1.15 } },
    { body: { height: 2 } },
    { body: { build: 'man', height: 1.85, chest: 1.1, waist: 0.85, shoulders: 0.5 } },
    { face: { nose: { width: 3 } } },
    { face: { shape: { width: 2 }, jaw: { width: -2, chin: 2 }, eyes: { size: 2, apart: -2 } } },
  ] as Person[]) {
    expect(judged(person), JSON.stringify(person)).toEqual([])
  }
})

test('measures that no body it knows has: which one, and what to write', () => {
  const [tall, ...more] = judged({ body: { height: 2.3 } })
  expect(more).toEqual([])
  expect(tall).toMatchObject({ severity: 'warning', kind: 'measure', path: ['body', 'height'], field: 'height' })
  expect(tall!.message).toMatch(
    /^body\.height 2\.3 is far from the people the model knows \(6\.\d deviations\): try 2\.0\d or less$/,
  )
  const [legs] = judged({ body: { height: 1.6, inseam: 0.95 } })
  expect(legs!.message).toMatch(
    /^body\.inseam 0\.95 with height 1\.6 is far from the people the model knows \(.* deviations\): try 0\.7\d or less$/,
  )
  const [thin] = judged({ body: { height: 2.05, waist: 0.55 } })
  expect(thin!.message).toMatch(
    /^body\.height 2\.05 with waist 0\.55 is far .* \(3\.\d deviations\): try 1\.9\d or less$/,
  )
  const [chest] = judged({ body: { chest: 1.3, underbust: 0.7 } })
  expect(chest!.path[0]).toBe('body')
  expect(chest!.message).toMatch(/try \d(\.\d+)? or (more|less)$/)
  // What is proposed is one the model knows.
  expect(judged({ body: { height: Number(/try (\S+)/.exec(tall!.message)![1]) } })).toEqual([])
  expect(judged({ body: { height: 1.6, inseam: Number(/try (\S+)/.exec(legs!.message)![1]) } })).toEqual([])
})

test("a child gets the check's own word and no second one", () => {
  const found = judged({ body: { height: 1.2 } })
  expect(found.map(({ message }) => message)).toEqual([
    expect.stringMatching(/^body\.height 1\.2 is below 1\.45: the model knows adults only/),
  ])
})

test('a face far from the faces it knows', () => {
  const all = Object.fromEntries(
    ['shape', 'jaw', 'cheeks', 'nose', 'mouth', 'eyes'].map((group) => [
      group,
      Object.fromEntries(
        FACE_FIELDS.filter((name) => name.startsWith(`${group}.`)).map((name) => [name.split('.')[1], 3]),
      ),
    ]),
  )
  const [first, ...more] = judged({ face: all })
  expect(more).toEqual([])
  expect(first).toMatchObject({ severity: 'warning', kind: 'face' })
  expect(first!.path[0]).toBe('face')
  expect(first!.path).toHaveLength(3)
  // With all of them far, one less is the first step.
  expect(first!.message).toMatch(
    /^face\.(\w+\.\w+) 3 with the other fields is far from the faces the model knows \(.* deviations\): leave \1 out \(it would be -?\d(\.\d)?\), then check again$/,
  )
  const written = { eyes: { apart: 3, size: -3 }, nose: { length: 3, depth: -2 } }
  const [two] = judged({ face: written })
  expect(two!.message).toMatch(
    /^face\.\w+\.\w+ -?\d with the other fields is far from the faces the model knows \(.* deviations\): try -?\d(\.\d)? or (more|less)$/,
  )
  const [, group, field] = two!.path as [string, 'eyes' | 'nose', string]
  const better: Record<string, Record<string, number>> = structuredClone(written)
  better[group]![field] = Number(/try (\S+)/.exec(two!.message)![1])
  expect(judged({ face: better })).toEqual([])
})
