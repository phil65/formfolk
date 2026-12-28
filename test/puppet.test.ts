import { expect, test } from 'bun:test'
import { Vector3 } from 'three'
import type { SkinnedMesh } from 'three'
import { parse } from 'yaml'
import { createActor, FEELING_NAMES, FEELINGS, GESTURE_NAMES } from '../src/act'
import { buildPuppet, PUPPET, puppetNotes } from '../src/puppet'
import { type Figure, jointsOf, packFigure, type Pose, posed, restPose, shaped, unpackFigure } from '../src/figure'
import { JOINTS, SHAPES, type ShapeName } from '../src/model'
import { checkPerson, EXAMPLES, GARMENT_KINDS, type Garment, HAIR_STYLES, type Person, readPerson } from '../src/person'
import { figureObject } from '../src/three'

const people = EXAMPLES.map(({ text }) => readPerson(parse(text)))
const figures = people.map((person) => buildPuppet(person))
const anna = figures[0]!
const named = (name: string) => figures[people.findIndex((person) => person.name === name)]!

/** What is wrong with a figure as data. */
function faults({ skeleton, parts, measures }: Figure): string[] {
  const out: string[] = []
  if (skeleton.joints.map(({ name }) => name).join() !== JOINTS.join()) out.push('joints')
  skeleton.joints.forEach(({ parent, rest, axis }, j) => {
    if (parent >= j || ![...rest, ...axis].every(Number.isFinite)) out.push(`joint ${j}`)
    if (Math.abs(Math.hypot(...axis) - 1) > 1e-6) out.push(`axis ${j}`)
  })
  if (skeleton.skinning.length > 256) out.push('too many skinning joints')
  if (!Object.values(measures).every((x) => Number.isFinite(x) && x >= 0)) out.push('measures')
  for (const part of parts) {
    const count = part.positions.length / 3
    if (![...part.positions, ...part.normals].every(Number.isFinite)) out.push(`${part.name}: numbers`)
    for (let v = 0; v < count; v++) {
      const [x, y, z] = [part.normals[v * 3]!, part.normals[v * 3 + 1]!, part.normals[v * 3 + 2]!]
      const normal = Math.sqrt(x * x + y * y + z * z)
      if (Math.abs(normal - 1) > 1e-3) out.push(`${part.name}: normal of ${v}`)
      let sum = 0
      for (let k = v * 4; k < v * 4 + 4; k++) sum += part.weights[k]!
      if (sum !== 255) out.push(`${part.name}: weights of ${v}`)
    }
    if (part.joints.some((bone) => bone >= skeleton.skinning.length)) out.push(`${part.name}: joints`)
    if (part.index.some((v) => v >= count)) out.push(`${part.name}: triangles`)
    for (const { shape, vertices, deltas } of part.shapes) {
      if (!SHAPES[shape] || !deltas.every(Number.isFinite)) out.push(`${part.name}: shape ${shape}`)
      if (vertices.some((v) => v >= part.moving)) out.push(`${part.name}: moving`)
    }
  }
  return out
}

/** The lowest vertex of a figure in a pose. */
const lowest = (figure: Figure, pose: Pose) =>
  Math.min(
    ...figure.parts.map((part) =>
      posed(figure, part, pose).reduce((low, y, i) => (i % 3 === 1 ? Math.min(low, y) : low), 9),
    ),
  )
const sound = (pose: Pose) => [...pose.root, ...pose.turns, ...pose.shapes].every(Number.isFinite)

test('every example person builds as a puppet, without a body file', () => {
  figures.forEach((figure, i) => {
    expect(faults(figure), people[i]!.name).toEqual([])
    expect(figure.model).toBe(PUPPET)
    expect(figure.name).toBe(people[i]!.name)
    expect(figure.manner).toBe(people[i]!.manner ?? 'calm')
    expect(Math.abs(lowest(figure, restPose(figure)))).toBeLessThan(1e-3)
  })
})

test('every kind of hair builds, at the ends of its fields', () => {
  for (const style of HAIR_STYLES) {
    for (const share of [0, 1]) {
      const hair = style === 'bald' ? { style } : { style, length: share, volume: share }
      expect(faults(buildPuppet({ hair })), style).toEqual([])
    }
  }
}, 20_000)

test('every kind of garment builds, on the smallest and the tallest too', () => {
  for (const kind of GARMENT_KINDS) expect(faults(buildPuppet({ wear: [{ kind }] })), kind).toEqual([])
  for (const body of [
    { height: 1.45, waist: 1.3 },
    { height: 2.1, waist: 0.6, inseam: 1.1 },
  ])
    expect(faults(buildPuppet({ body }))).toEqual([])
  expect(faults(buildPuppet({ wear: [] }))).toEqual([])
})

test('clothes at the ends of their fields: sound, and nothing under the floor', () => {
  const worn: Garment[][] = [0, 1].flatMap((share): Garment[][] => [
    [
      { kind: 'sweater', sleeves: share, length: share, fit: share, neck: 'roll' },
      { kind: 'jacket', sleeves: share, length: share, fit: share, open: true },
      { kind: 'trousers', length: share, fit: share, flare: share },
      { kind: 'boots', shaft: share },
    ],
    [
      { kind: 'skirt', length: share, fit: share, flare: share },
      { kind: 'sandals', soleHeight: 0.12 * share },
    ],
  ])
  for (const wear of [...worn, [{ kind: 'shoes', soleHeight: 0 }], [{ kind: 'sandals', soleHeight: 0.002 }]]) {
    const figure = buildPuppet({ wear: wear as Garment[] })
    expect(faults(figure), JSON.stringify(wear)).toEqual([])
    const low = Math.min(...figure.parts.flatMap(({ positions }) => [...positions].filter((_, i) => i % 3 === 1)))
    expect(low, JSON.stringify(wear)).toBeGreaterThan(-1e-6)
  }
})

test('a field that is there and undefined is one that is not there', () => {
  const [bare, said] = [{ kind: 'shoes' }, { kind: 'shoes', soleHeight: undefined }] as Garment[]
  expect(buildPuppet({ wear: [said!] })).toEqual(buildPuppet({ wear: [bare!] }))
  expect(puppetNotes({ body: { neck: undefined } } as unknown as Person)).toEqual([])
})

test('the seed moves the curls, the name does not', () => {
  const curls = (person: Person) =>
    buildPuppet({ ...person, body: { seed: 1 }, face: { seed: 1 }, hair: { style: 'curls' } }).parts.find(
      ({ name }) => name === 'hair',
    )!
  expect(curls({ name: 'Ada' })).toEqual(curls({ name: 'Ida' }))
  expect(curls({ seed: 3 }).positions).not.toEqual(curls({ seed: 4 }).positions)
})

test('a text says how tall somebody is, what they wear and who they are', () => {
  expect(anna.measures.height).toBeCloseTo(1.68, 6)
  expect(named('Bruno').measures.waist / 1.92).toBeGreaterThan(anna.measures.waist / 1.68)
  expect(named('Walter').parts.map(({ name }) => name)).toEqual(
    expect.arrayContaining(['shirt', 'jacket', 'trousers', 'shoes', 'hair']),
  )
  expect(named('Gus').parts.some(({ name }) => name === 'hair')).toBe(false)
  // The skin has the colour of the text, flat.
  expect([...anna.parts[0]!.colors.subarray(0, 3)]).toEqual([0xd9, 0xa0, 0x7e])
  expect(buildPuppet({ seed: 7 })).toEqual(buildPuppet({ seed: 7 }))
  expect(buildPuppet({ seed: 7 }).measures).not.toEqual(buildPuppet({ seed: 8 }).measures)
})

test('fields that do not show are warnings that say so, not errors', () => {
  const person: Person = {
    body: { height: 1.7, neck: 0.4 },
    face: { jaw: { chin: 1 } },
    style: { plain: 0.5 },
    hair: { style: 'bun', length: 0.4 },
    wear: [
      { kind: 'shirt', neck: 'v' },
      { kind: 'sweater', neck: 'v' },
    ],
  }
  const found = checkPerson(person, { judge: puppetNotes })
  expect(found.map(({ path }) => path.join('.'))).toEqual([
    ...['body.neck', 'face.jaw.chin', 'style.plain', 'hair.length', 'wear.1.neck'],
  ])
  for (const { severity, message } of found) {
    expect(severity).toBe('warning')
    expect(message).toContain('does not show')
  }
  expect(checkPerson(people[0], { judge: puppetNotes })).toEqual([])
})

test('its feet stand on the floor while it stands, walks and sits', () => {
  for (const name of ['Pip', 'Carla', 'Bruno']) {
    const figure = named(name)
    const actor = createActor(figure)
    const there = actor.go({ at: 0.5, to: [0, 0, 2] })
    const seated = actor.sit({ at: there + 0.2 })
    for (const t of [0, seated + 0.5]) expect(Math.abs(lowest(figure, actor.poseAt(t))), name).toBeLessThan(0.006)
    for (let t = 0.5; t < there; t += 0.15) {
      const pose = actor.poseAt(t)
      expect(sound(pose)).toBe(true)
      const low = lowest(figure, pose)
      // A shoe that rolls over its toes dips a little; nobody floats or sinks in.
      expect(low, `${name} at ${t}`).toBeGreaterThan(-0.03)
      expect(low, `${name} at ${t}`).toBeLessThan(0.02)
    }
    const hips = jointsOf(figure, actor.poseAt(seated + 0.5))[1]!
    expect(hips).toBeLessThan(jointsOf(figure, actor.poseAt(0))[1]!)
  }
})

/** How far the vertices of a part go between two faces, at most. */
function stirred(figure: Figure, name: string, a: ArrayLike<number>, b: ArrayLike<number>): number {
  const part = figure.parts.find((one) => one.name === name)!
  const [one, two] = [shaped(part, a), shaped(part, b)]
  return one.reduce((most, x, i) => Math.max(most, Math.abs(x - two[i]!)), 0)
}

test('it speaks, blinks, looks and feels, and the face shows it', () => {
  const actor = createActor(anna, { idle: false })
  const calm = actor.poseAt(0).shapes
  actor.say('Hello, how are you?', { at: 1 })
  expect(stirred(anna, 'mouth', calm, actor.poseAt(1.1).shapes)).toBeGreaterThan(0.02)
  actor.look([3, 1.2, 2], { at: 5 })
  expect(stirred(anna, 'eyes', calm, actor.poseAt(5.2).shapes)).toBeGreaterThan(0.01)
  const shut = new Float32Array(SHAPES.length)
  shut[SHAPES.indexOf('eyes_closed_l')] = 1
  expect(stirred(anna, 'lids', calm, shut)).toBeGreaterThan(0.05)
  for (const name of FEELING_NAMES) {
    const face = new Float32Array(SHAPES.length)
    for (const [shape, amount] of Object.entries(FEELINGS[name].face)) face[SHAPES.indexOf(shape as ShapeName)] = amount
    const most = Math.max(...['mouth', 'lids', 'brows'].map((part) => stirred(anna, part, calm, face)))
    expect(most, name).toBeGreaterThan(0.02)
  }
  for (const name of GESTURE_NAMES) actor.gesture(name, { at: actor.busyUntil })
  actor.point([2, 1, 2], { at: actor.busyUntil })
  for (let t = 0; t < actor.busyUntil; t += 0.4) expect(sound(actor.poseAt(t))).toBe(true)
})

test('it packs and comes back, and acts the same', () => {
  for (const figure of [anna, named('Mei')]) {
    const back = unpackFigure(packFigure(figure))
    expect(back.skeleton).toEqual(figure.skeleton)
    expect(back.measures).toEqual(figure.measures)
    expect(back.model).toBe(PUPPET)
    back.parts.forEach((part, i) => {
      const own = figure.parts[i]!
      expect(part.index).toEqual(own.index)
      expect(part.weights).toEqual(own.weights)
      expect(part.moving).toBe(own.moving)
      expect(part.shapes.map(({ shape }) => shape)).toEqual(own.shapes.map(({ shape }) => shape))
      const far = part.positions.reduce((most, x, k) => Math.max(most, Math.abs(x - own.positions[k]!)), 0)
      expect(far).toBeLessThan(1e-4)
    })
    const [one, two] = [figure, back].map((who) => {
      const actor = createActor(who)
      actor.go({ at: 0, to: [0, 0, 2] })
      return actor.poseAt(1.3)
    })
    expect(two!.turns).toEqual(one!.turns)
  }
})

test('three.js draws it where the pose has it, free cloth too', () => {
  const mei = named('Mei')
  const thing = figureObject(mei)
  const actor = createActor(mei)
  actor.sit({ at: 0 })
  const pose = actor.poseAt(2)
  thing.applyPose(pose)
  thing.object.updateMatrixWorld(true)
  const at = new Vector3()
  for (const name of ['skin', 'skirt', 'mouth']) {
    const part = mei.parts.find((one) => one.name === name)!
    const mesh = thing.object.children.find((child) => child.name === name) as SkinnedMesh
    const want = posed(mei, part, pose)
    for (let v = 0; v < want.length / 3; v += 23) {
      mesh.getVertexPosition(v, at)
      expect(at.distanceTo(new Vector3(want[v * 3], want[v * 3 + 1], want[v * 3 + 2]))).toBeLessThan(2e-5)
    }
  }
  thing.dispose()
})
