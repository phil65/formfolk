import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import {
  type BodyFacts,
  buildFigure,
  describeFigure,
  express,
  type Figure,
  jointsOf,
  MOODS,
  type Part,
  type Pose,
  posed,
  POSES,
  restPose,
  shaped,
} from '../src/figure'
import { growBody, growModes } from '../src/figure/build'
import { GROUPS, JOINTS, LIMBS, SHAPES } from '../src/model'
import type { Person } from '../src/person'
import { model } from './body'

const average = growBody({}, model)
const partOf = (figure: { parts: Part[] }, name: string) => figure.parts.find((part) => part.name === name)!
const xyz = (array: ArrayLike<number>, v: number): [number, number, number] => [
  array[v * 3]!,
  array[v * 3 + 1]!,
  array[v * 3 + 2]!,
]
const distance = (a: readonly number[], b: readonly number[]) =>
  Math.sqrt((a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2 + (a[2]! - b[2]!) ** 2)

/** The normal of each triangle, not made unit: its length is twice the area. */
function faceNormals(positions: Float32Array, index: Uint32Array): Float64Array {
  const out = new Float64Array(index.length)
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [xyz(positions, index[t]!), xyz(positions, index[t + 1]!), xyz(positions, index[t + 2]!)]
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    out.set([u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], t)
  }
  return out
}

/**
 * Of the triangles that look the other way than on the average person: the area of the largest, in mm². Not counted
 * is the front of the crotch, where a man's body stands out and its underside looks down: that is his shape.
 */
function turnedOver(part: Part, like: Part): number {
  const mine = faceNormals(part.positions, part.index)
  const theirs = faceNormals(like.positions, like.index)
  let largest = 0
  for (let t = 0; t < mine.length; t += 3) {
    const dot = mine[t]! * theirs[t]! + mine[t + 1]! * theirs[t + 1]! + mine[t + 2]! * theirs[t + 2]!
    const area = Math.sqrt(theirs[t]! ** 2 + theirs[t + 1]! ** 2 + theirs[t + 2]! ** 2) / 2
    const [x, y, z] = like.positions.subarray(like.index[t]! * 3, like.index[t]! * 3 + 3)
    const crotch = part.name === 'skin' && Math.abs(x!) < 0.05 && y! > 0.72 && y! < 0.8 && z! > 0.04
    if (dot < 0 && !crotch) largest = Math.max(largest, area * 1e6)
  }
  return largest
}

test("people in poses are where GNM's own code has them", async () => {
  const fixture: {
    vertices: number[]
    cases: { modes: number[]; turns: number[]; root: number[]; vertices: number[] }[]
  } = await Bun.file(resolve(import.meta.dir, '../data/posed.json')).json()
  let worst = 0
  let sum = 0
  for (const given of fixture.cases) {
    const { parts, facts } = growModes(model, Float64Array.from(given.modes))
    const figure = { skeleton: facts.skeleton } as Figure
    const hips = facts.skeleton.joints[0]!.rest
    const pose: Pose = {
      root: [hips[0] + given.root[0]!, hips[1] + given.root[1]!, hips[2] + given.root[2]!],
      turns: Float32Array.from(given.turns),
      shapes: new Float32Array(SHAPES.length),
    }
    const all = parts.map((part) => posed(figure, part, pose))
    const starts = parts.map((_, i) => parts.slice(0, i).reduce((n, part) => n + part.positions.length / 3, 0))
    fixture.vertices.forEach((v, i) => {
      const part = starts.findLastIndex((start) => start <= v)
      const off = distance(xyz(all[part]!, v - starts[part]!), xyz(given.vertices, i))
      worst = Math.max(worst, off)
      sum += off
    })
  }
  // What is left is the file: whole steps of 0.05 mm, four joints a vertex, weights in 255ths.
  expect(worst).toBeLessThan(0.003)
  expect(sum / (fixture.cases.length * fixture.vertices.length)).toBeLessThan(0.0003)
})

test('the same text grows the same figure', () => {
  const person: Person = { seed: 5, body: { build: 'woman', height: 1.7 }, style: { head: 1.2, eyes: 1.3 }, wear: [] }
  const one = buildFigure(person, model)
  const two = buildFigure(structuredClone(person), model)
  expect(two.parts.slice(0, 4).map((part) => part.name)).toEqual(['skin', 'eyes', 'teeth', 'tongue'])
  one.parts.forEach((part, i) => {
    expect(two.parts[i]!.positions).toEqual(part.positions)
    expect(two.parts[i]!.colors).toEqual(part.colors)
  })
  expect(one.model).toBe(model.id)
})

const PEOPLE: Person[] = [
  {},
  { body: { build: 'woman' } },
  { body: { build: 'man', height: 1.92, chest: 1.08, waist: 0.86 } },
  { body: { height: 1.75, waist: 1.15 } },
  { body: { build: 'woman', height: 1.58, chest: 0.84, waist: 0.66, hip: 0.92 } },
  { seed: 1 },
  { seed: 2, body: { build: 'man' } },
  { seed: 3, body: { build: 'woman', height: 1.8 } },
  { body: { height: 2.05, waist: 0.75 } },
  { face: { seed: 7, nose: { width: 3 }, jaw: { width: -3 } } },
  { style: { head: 1.3, eyes: 1.4 } },
  { style: { head: 1.5, eyes: 1.6, hands: 1.3, feet: 1.3 }, seed: 4 },
  { style: { plain: 1, eyes: 0.8, head: 0.9 }, seed: 6 },
]

test('people stand on the floor, whole and right side out', () => {
  for (const person of PEOPLE) {
    const said = JSON.stringify(person)
    const { parts, facts } = growBody(person, model)
    for (const part of parts) {
      expect(part.positions.every(Number.isFinite), said).toBe(true)
      expect(part.normals.every(Number.isFinite), said).toBe(true)
      // A sliver at the wrist and a triangle in the fold of the armpit turn over on some, nothing that is seen.
      expect(turnedOver(part, partOf(average, part.name)), `${said}: ${part.name}`).toBeLessThan(10)
    }
    const skin = parts[0]!
    let low = Infinity
    let high = -Infinity
    for (let i = 1; i < skin.positions.length; i += 3) {
      low = Math.min(low, skin.positions[i]!)
      high = Math.max(high, skin.positions[i]!)
    }
    expect(low, said).toBeCloseTo(0, 5)
    // The highest and the lowest vertex are a millimetre apart from the height at most. A larger head comes on top.
    if (!person.style?.head) expect(Math.abs(high - facts.measures.height), said).toBeLessThan(1e-3)
    if (person.body?.height && !person.style) expect(Math.abs(high - person.body.height), said).toBeLessThan(1e-3)
  }
})

/** Each eye's ball, and how far the skin of its socket is from the ball's middle, in radii. */
function sockets({ parts, facts }: { parts: Part[]; facts: BodyFacts }) {
  const eyes = partOf({ parts }, 'eyes').positions
  return (['left', 'right'] as const).map((side) => {
    const sign = side === 'left' ? 1 : -1
    const middle = facts.skeleton.joints[JOINTS.indexOf(`${side}_eye`)]!.rest
    const ball: number[] = []
    for (let v = 0; v < eyes.length / 3; v++) if (eyes[v * 3]! * sign > 0) ball.push(distance(xyz(eyes, v), middle))
    ball.sort((a, b) => a - b)
    const radius = ball[Math.floor(ball.length * 0.9)]!
    const rim: number[] = []
    facts.groups.eye_sockets.forEach((inside, v) => {
      if (inside && facts.positions[v * 3]! * sign > 0) rim.push(distance(xyz(facts.positions, v), middle) / radius)
    })
    rim.sort((a, b) => a - b)
    return { radius, round: ball[0]! / radius, middle: rim[rim.length >> 1]!, far: rim[rim.length - 1]! }
  })
}

test('the eyes stay in their sockets, whatever the face and the style', () => {
  const natural = sockets(average)[0]!
  expect(natural.radius).toBeCloseTo(0.0145, 3)
  const faces: Person[] = [
    ...(['size', 'apart', 'tilt'] as const).flatMap((field) => [
      { face: { eyes: { [field]: 3 } } },
      { face: { eyes: { [field]: -3 } } },
    ]),
    { face: { shape: { depth: 3 }, brows: { height: -3 } } },
    { face: { nose: { depth: 3 }, cheeks: { full: 3 } } },
    { face: { seed: 9 } },
    { face: { seed: 12 }, body: { build: 'man' } },
    { style: { eyes: 0.8 } },
    { style: { eyes: 1.4 } },
    { style: { eyes: 2 } },
    { style: { head: 1.5, eyes: 1.5 } },
    { face: { seed: 9, eyes: { size: -3 } }, style: { eyes: 1.6 } },
  ]
  for (const person of faces) {
    for (const eye of sockets(growBody(person, model))) {
      const said = `${JSON.stringify(person)}: ${JSON.stringify(eye)}`
      // The ball is a ball, the lids lie on it, and no skin of the socket is far in front of it.
      expect(eye.round, said).toBeGreaterThan(0.85)
      expect(eye.middle, said).toBeGreaterThan(0.75)
      expect(eye.middle, said).toBeLessThan(1)
      expect(eye.far, said).toBeLessThan(1.15)
    }
  }
  const large = sockets(growBody({ style: { eyes: 1.4 } }, model))[0]!
  expect(large.radius / natural.radius).toBeCloseTo(1.4, 1)
})

test('an open jaw takes the lower teeth and the tongue along', () => {
  const figure = buildFigure({}, model)
  const pose = restPose(figure)
  pose.shapes[SHAPES.indexOf('jaw_drop')] = 1
  const moved = (name: string) => {
    const part = partOf(figure, name)
    const now = shaped(part, pose.shapes)
    const by = Array.from({ length: now.length / 3 }, (_, v) => part.positions[v * 3 + 1]! - now[v * 3 + 1]!)
    return by.sort((a, b) => a - b)
  }
  const teeth = moved('teeth')
  // The upper half stays, the lower half goes down by centimetres.
  expect(teeth[Math.floor(teeth.length * 0.2)]!).toBeCloseTo(0, 4)
  expect(teeth[Math.floor(teeth.length * 0.9)]!).toBeGreaterThan(0.015)
  const tongue = moved('tongue')
  expect(tongue[tongue.length >> 1]!).toBeGreaterThan(0.005)
  const skin = moved('skin')
  expect(skin[skin.length - 1]!).toBeGreaterThan(0.02)
})

test('a style changes the drawing, not the measures', () => {
  const natural = growBody({ body: { height: 1.75 } }, model)
  const drawn = growBody({ body: { height: 1.75 }, style: { head: 1.3, hands: 1.2, feet: 1.2 } }, model)
  const width = ({ facts }: typeof natural) => facts.landmarks.ear_left_top![0] - facts.landmarks.ear_right_top![0]
  expect(width(drawn) / width(natural)).toBeCloseTo(1.3, 1)
  for (const name of ['height', 'chest', 'waist', 'hip', 'inseam'] as const) {
    expect(drawn.facts.measures[name]).toBe(natural.facts.measures[name])
  }
  expect(drawn.facts.measures.eyeHeight).toBeGreaterThan(natural.facts.measures.eyeHeight)
  expect(Math.max(...drawn.facts.scale)).toBeCloseTo(1.3, 1)
  expect(Math.min(...drawn.facts.scale)).toBe(1)
})

test('colours: skin, blush, lips and eyes are those of the text', () => {
  const figure = buildFigure(
    { skin: { color: '#8d5a3c', blush: 0 }, face: { eyes: { color: '#3f7a4d' }, mouth: { color: '#aa2244' } } },
    model,
  )
  const count = (part: Part, hex: string) => {
    const want = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
    let n = 0
    for (let v = 0; v < part.colors.length / 3; v++) if (want.every((c, a) => part.colors[v * 3 + a] === c)) n++
    return n
  }
  const skin = partOf(figure, 'skin')
  expect(count(skin, '#8d5a3c')).toBeGreaterThan(skin.positions.length / 3 / 2)
  expect(count(skin, '#aa2244')).toBeGreaterThan(50)
  expect(count(partOf(figure, 'eyes'), '#3f7a4d')).toBeGreaterThan(20)
  const blushed = buildFigure({ skin: { color: '#8d5a3c', blush: 1 } }, model)
  expect(count(partOf(blushed, 'skin'), '#8d5a3c')).toBeLessThan(count(skin, '#8d5a3c'))
})

test('poses: every one is whole, and the feet are on the floor', () => {
  const figure = buildFigure({ body: { build: 'man' } }, model)
  const skin = figure.parts[0]!
  for (const [name, make] of Object.entries(POSES)) {
    const pose = make(figure)
    const now = posed(figure, skin, pose)
    expect(now.every(Number.isFinite), name).toBe(true)
    let low = Infinity
    for (let i = 1; i < now.length; i += 3) low = Math.min(low, now[i]!)
    expect(Math.abs(low), name).toBeLessThan(0.03)
  }
  const at = (pose: Pose, joint: (typeof JOINTS)[number]) => xyz(jointsOf(figure, pose), JOINTS.indexOf(joint))
  const stand = POSES.stand(figure)
  expect(at(stand, 'left_hand')[1]).toBeLessThan(at(stand, 'hips')[1])
  expect(at(stand, 'left_hand')[0]).toBeGreaterThan(0.15)
  expect(at(POSES['arms-up'](figure), 'left_hand')[1]).toBeGreaterThan(at(stand, 'head')[1])
  expect(at(POSES.squat(figure), 'hips')[1]).toBeLessThan(at(stand, 'hips')[1] - 0.3)
  // At rest a pose changes nothing.
  const rest = posed(figure, skin, restPose(figure))
  let off = 0
  for (let i = 0; i < rest.length; i++) off = Math.max(off, Math.abs(rest[i]! - skin.positions[i]!))
  expect(off).toBeLessThan(1e-5)
})

test('moods are faces of the model, and a figure says what it is', () => {
  const figure = buildFigure({ name: 'Anna', body: { height: 1.68 }, wear: [] }, model)
  const pose = restPose(figure)
  express(pose, 'smile')
  expect(pose.shapes[SHAPES.indexOf('lip_corner_puller_l')]).toBe(1)
  express(pose, 'calm')
  expect(pose.shapes.every((amount) => amount === 0)).toBe(true)
  for (const shapes of Object.values(MOODS)) {
    for (const name of Object.keys(shapes)) expect(SHAPES).toContain(name as (typeof SHAPES)[number])
  }
  expect(describeFigure(figure)).toMatch(
    /^Anna, 1\.68 m tall, eyes at 1\.5\d m, barefoot; walks \w+\.\nMeasures: chest /,
  )
})

test('what clothes and hair are told about the skin', () => {
  const { facts, parts } = average
  const count = facts.positions.length / 3
  expect(facts.positions).toBe(parts[0]!.positions)
  for (const each of [facts.limb, facts.along, facts.around, facts.scale]) expect(each.length).toBe(count)
  expect(Math.max(...facts.limb)).toBe(LIMBS.length - 1)
  expect(Math.min(...facts.along)).toBeGreaterThanOrEqual(0)
  expect(Math.max(...facts.along)).toBeLessThanOrEqual(1)
  for (const name of GROUPS) expect(facts.groups[name].length, name).toBe(count)
  expect(facts.groups.scalp.reduce((n, x) => n + x, 0)).toBeGreaterThan(500)
  // Left is the person's own: +x.
  const leftArm = LIMBS.indexOf('arm_left')
  let x = 0
  let arms = 0
  facts.limb.forEach((limb, v) => {
    if (limb !== leftArm) return
    x += facts.positions[v * 3]!
    arms++
  })
  expect(x / arms).toBeGreaterThan(0.2)
  const { crown, hairline, occiput, chin_front } = facts.landmarks
  expect(crown![1]).toBeCloseTo(facts.measures.height, 2)
  expect(hairline![2]).toBeGreaterThan(crown![2])
  expect(occiput![2]).toBeLessThan(crown![2])
  expect(chin_front![1]).toBeLessThan(hairline![1] - 0.12)
  // Along an arm: the shoulder is 0, the wrist 1.
  const wrist = facts.skeleton.joints[JOINTS.indexOf('left_hand')]!.rest
  let nearest = 0
  let best = Infinity
  facts.limb.forEach((limb, v) => {
    const d = distance(xyz(facts.positions, v), wrist)
    if (limb === leftArm && d < best) {
      best = d
      nearest = v
    }
  })
  expect(facts.along[nearest]!).toBeGreaterThan(0.9)
})
