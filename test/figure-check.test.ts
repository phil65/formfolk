// A built figure as data: what is wrong with one, and an actor that refuses one it would move wrongly.
import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import { buildFigure, buildPuppet, checkFigure, type Figure, packFigure, readModel, SHAPES, unpackFigure } from '../src'
import { ACTED_SHAPES, createActor, tell } from '../src/act'

/** The smaller body: what is asked here is the same with both. */
const model = await readModel(
  new Uint8Array(await Bun.file(resolve(import.meta.dir, '../data/body-coarse.bin')).arrayBuffer()),
)
const anna = buildFigure({ name: 'Anna', wear: [{ kind: 'skirt' }, { kind: 'shirt' }], hair: { style: 'long' } }, model)
const lotte = buildPuppet({ name: 'Lotte', hair: { style: 'bun' } })

/** A copy that may be broken: the arrays are its own. */
const copyOf = (figure: Figure): Figure => unpackFigure(packFigure(figure))
const first = (figure: Figure) => checkFigure(figure)[0]

test('what the builders make has no problems, packed and unpacked as well', () => {
  for (const figure of [anna, lotte, copyOf(anna), copyOf(lotte)]) expect(checkFigure(figure)).toEqual([])
})

test('an actor refuses a figure without a joint it turns, and says which', () => {
  const blind = copyOf(lotte)
  blind.skeleton.joints = blind.skeleton.joints.map((joint) =>
    joint.name.endsWith('_eye') ? { ...joint, name: `${joint.name}_gone` as never } : joint,
  )
  expect(() => createActor(blind)).toThrow(
    'Lotte can not act: the skeleton has no joint left_eye, right_eye: an actor finds all 64 by their names (JOINTS)',
  )
  const problems = checkFigure(blind)
  expect(problems.map(({ severity, path }) => [severity, path.join('.')])).toEqual([
    ['error', 'skeleton.joints'],
    ['error', 'skeleton.joints'],
  ])
  expect(problems[0]!.message).toMatch(/^the skeleton has no joint left_eye, right_eye: an actor finds all 64/)
  expect(problems[1]!.message).toMatch(/^the skeleton has a joint left_eye_gone, right_eye_gone that nothing turns/)
})

test('joints out of order are errors, for the check and for an actor', () => {
  const late = copyOf(lotte)
  late.skeleton.joints[3]!.parent = 7
  expect(first(late)).toMatchObject({ severity: 'error', path: ['skeleton', 'joints', 3] })
  expect(() => createActor(late)).toThrow('Lotte can not act: the joint spine_3 has the parent 7: parents come first')

  // A second joint that nothing carries: its turn would be written over the hips'.
  const roots = copyOf(lotte)
  roots.skeleton.joints[6]!.parent = -1
  expect(first(roots)!.message).toMatch(/has the parent -1: parents come first, so it is 0 to 5$/)
  expect(() => createActor(roots)).toThrow('can not act')

  const broken = copyOf(lotte)
  broken.skeleton.joints[3]!.parent = Number.NaN
  expect(() => createActor(broken)).toThrow('has the parent NaN')

  // Each joint has its parent before it, and yet a stage that finds them by their place would take the wrong leg.
  const swapped = copyOf(lotte)
  const { joints } = swapped.skeleton
  const [a, b] = [
    joints.findIndex(({ name }) => name === 'left_eye'),
    joints.findIndex(({ name }) => name === 'right_eye'),
  ]
  ;[joints[a], joints[b]] = [joints[b]!, joints[a]!]
  expect(first(swapped)!.message).toMatch(/^the joint at place \d+ is right_eye, JOINTS has left_eye there/)
  expect(() => createActor(swapped)).toThrow('the joints come in the order of JOINTS')
})

test('free cloth, measures, manner and material are checked as well', () => {
  const skirt = copyOf(anna)
  const d = skirt.skeleton.skinning.findIndex(({ drape }) => drape)
  expect(d).toBeGreaterThan(0)
  skirt.skeleton.skinning[d]!.drape!.on = 999
  expect(first(skirt)).toMatchObject({ severity: 'error', path: ['skeleton', 'skinning', d, 'drape'] })
  expect(first(skirt)!.message).toMatch(/it hangs on 999, which is -1 or a skinning joint before it/)
  const loose = copyOf(anna)
  loose.skeleton.skinning[d]!.drape!.lines = []
  expect(first(loose)!.message).toMatch(/it has no lines that push it/)
  // A number too few is one that is none as soon as somebody sits.
  for (const [key, few] of [
    ['lies', [0.5, 0.5]],
    ['never', [0, 0]],
    ['toward', [1]],
    ['rest', []],
  ] as const) {
    const lying = copyOf(anna)
    Object.assign(lying.skeleton.skinning[d]!.drape!, { [key]: few })
    expect(first(lying)!.message).toMatch(/its rest, toward, never and lies are three numbers each/)
  }
  const flat = copyOf(anna)
  flat.skeleton.joints[3]!.rest = [0, 1] as never
  expect(first(flat)!.message).toMatch(/^the joint \w+ rests at 0, 1 with the axis/)
  const driven = copyOf(anna)
  driven.skeleton.skinning[0]!.fraction = Number.NaN
  expect(first(driven)).toMatchObject({ path: ['skeleton', 'skinning', 0] })

  const legless = copyOf(lotte)
  legless.measures.inseam = 0
  expect(first(legless)).toMatchObject({
    message: 'measures.inseam is 0: metres an actor steps and sits by, from 0.01 to 3',
    path: ['measures', 'inseam'],
  })
  const brisk = copyOf(lotte)
  brisk.manner = 'brisk' as never
  expect(first(brisk)).toMatchObject({ message: 'manner is brisk: one of calm, lively, tired, proud' })
  const metal = copyOf(lotte)
  metal.parts[0]!.material.kind = 'metal' as never
  expect(first(metal)).toMatchObject({ path: ['parts', 0, 'material'] })
})

test('a part with broken numbers is an error that names the part', () => {
  const weights = copyOf(anna)
  weights.parts[0]!.weights[2] = 9
  expect(first(weights)).toMatchObject({ severity: 'error', path: ['parts', 0, 'weights'] })
  expect(first(weights)!.message).toMatch(/^the part skin has 1 vertices whose four weights do not sum to 255/)

  const corner = copyOf(anna)
  corner.parts[1]!.index[0] = 4_000_000
  expect(first(corner)).toMatchObject({ severity: 'error', path: ['parts', 1, 'index'] })

  const place = copyOf(lotte)
  place.parts[0]!.positions[4] = Number.NaN
  expect(first(place)!.message).toMatch(/has 1 numbers in positions and normals that are none/)

  const joint = copyOf(lotte)
  joint.parts[0]!.joints[0] = 250
  expect(first(joint)).toMatchObject({ severity: 'error', path: ['parts', 0, 'joints'] })

  const short = copyOf(lotte)
  short.parts[0]!.normals = short.parts[0]!.normals.subarray(3)
  expect(first(short)!.message).toMatch(
    /three for each vertex and each triangle; normals has \d+ numbers and needs \d+/,
  )

  const tall = copyOf(lotte)
  tall.measures.height = 168
  expect(first(tall)).toMatchObject({ message: 'measures.height is 168: metres from 0.3 to 3' })
})

test('a face shape an actor uses and no part has is a warning: the figure still acts', () => {
  const figure = copyOf(lotte)
  const jaw = SHAPES.indexOf('jaw_drop')
  for (const part of figure.parts) part.shapes = part.shapes.filter(({ shape }) => shape !== jaw)
  expect(checkFigure(figure)).toEqual([
    {
      message:
        'no part moves with the face shape jaw_drop: an actor uses it for feelings, speech, looking and blinking, which show less',
      severity: 'warning',
      path: ['parts'],
    },
  ])
  const actor = createActor(figure)
  actor.say('hallo', { at: 0 })
  expect(actor.poseAt(0.2).shapes[jaw]).toBeGreaterThan(0)
})

test('a shape asked for by hand that the figure has not: the order says that nothing shows', () => {
  const order = { face: { at: 1, shape: 'tongue_out' } } as const
  expect(tell(createActor(lotte), order).text).toBe('Lotte has no shape tongue_out in the face: nothing shows.')
  expect(tell(createActor(anna), order).text).toMatch(/^The shape tongue_out is at 1 from 1 s/)
})

test('the shapes an actor moves by itself are 46 of the 68, and a puppet has them all', () => {
  expect(ACTED_SHAPES).toHaveLength(46)
  expect(SHAPES).toHaveLength(68)
  const has = new Set(lotte.parts.flatMap(({ shapes }) => shapes.map(({ shape }) => SHAPES[shape])))
  expect(ACTED_SHAPES.filter((name) => !has.has(name))).toEqual([])
})
