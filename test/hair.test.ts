import { expect, test } from 'bun:test'
import { parse } from 'yaml'
import {
  about,
  buildFigure,
  express,
  needsModel,
  type Part,
  posed,
  POSES,
  restPose,
  shaped,
  times,
  turn,
} from '../src/figure'
import { growBody } from '../src/figure/build'
import { brows, hair, headOf, lashes, STYLES } from '../src/hair'
import { dressed } from '../src/hair/head'
import { EXAMPLES, type HairStyle, type Person, readPerson } from '../src/person'
import { model } from './body'

const PEOPLE = EXAMPLES.map(({ name, text }) => ({ name, person: readPerson(parse(text)) })).filter(({ person }) =>
  needsModel(person),
)
const ALL: HairStyle[] = ['bald', ...(Object.keys(STYLES) as HairStyle[])]
const partOf = (figure: { parts: Part[] }, name: string) => figure.parts.find((part) => part.name === name)!

/** What every part has to keep, whoever made it. */
function sound(part: Part, bones: number): void {
  const count = part.positions.length / 3
  expect(count).toBeGreaterThan(0)
  expect(count).toBeLessThanOrEqual(65535)
  expect(part.normals.length).toBe(count * 3)
  expect(part.colors.length).toBe(count * 3)
  expect(part.index.length % 3).toBe(0)
  let worst = 0
  for (let v = 0; v < count; v++) {
    const sum = part.weights[v * 4]! + part.weights[v * 4 + 1]! + part.weights[v * 4 + 2]! + part.weights[v * 4 + 3]!
    worst = Math.max(worst, Math.abs(sum - 255))
  }
  expect(worst).toBe(0)
  expect(Math.max(...part.joints)).toBeLessThan(bones)
  expect(part.index.every((v) => v < count)).toBe(true)
  expect(part.positions.every(Number.isFinite)).toBe(true)
  expect(part.normals.every(Number.isFinite)).toBe(true)
}

test('there are the nine styles of the format', () => {
  expect(ALL).toEqual(['bald', 'buzz', 'crop', 'side', 'bob', 'long', 'bun', 'ponytail', 'curls'])
})

test('every style builds on every example, at any length', () => {
  for (const { name, person } of PEOPLE) {
    const { facts } = growBody(person, model)
    const head = headOf(facts)
    const bones = facts.skeleton.skinning.length
    ALL.forEach((style, k) => {
      // Lengths and volumes take turns, so each style has both ends somewhere among the examples.
      const length = [0, 0.5, 1][(k + name.length) % 3]!
      const made = hair(facts, { ...person, hair: { ...person.hair, style, length, volume: 1 - length } })
      if (style === 'bald') return expect(made.parts).toEqual([])
      expect(made.parts.map((part) => part.name)).toEqual(['hair'])
      const part = made.parts[0]!
      sound(part, bones)
      // No face shape moves hair, and it hides no skin.
      expect(part.moving).toBe(0)
      expect(made.hidden).toBeUndefined()
      // It is on this head: nothing above a hand over the crown, nothing below the hips, nothing far off.
      let [top, low, far] = [-Infinity, Infinity, 0]
      for (let v = 0; v < part.positions.length; v += 3) {
        top = Math.max(top, part.positions[v + 1]!)
        low = Math.min(low, part.positions[v + 1]!)
        far = Math.max(far, Math.hypot(part.positions[v]! - head.centre[0], part.positions[v + 2]! - head.centre[2]))
      }
      expect(top).toBeGreaterThan(head.levels.crown)
      expect(top).toBeLessThan(head.levels.crown + 0.2 * head.size)
      expect(low).toBeGreaterThan(head.levels.chest - 0.4)
      expect(far).toBeLessThan(0.4 * Math.max(1, head.size))
    })
  }
}, 120_000)

test('the hairline is closed: it runs from the forehead past the ears to the nape without a jump', () => {
  for (const person of [{}, { style: { head: 1.5 } }, { seed: 4, body: { build: 'man' } }] as Person[]) {
    const head = headOf(growBody(person, model).facts)
    let before = head.hairline(-180)
    for (let az = -179.5; az <= 180; az += 0.5) {
      const el = head.hairline(az)
      expect(Math.abs(el - before)).toBeLessThan(6)
      expect(el).toBeLessThan(75)
      expect(el).toBeGreaterThanOrEqual(-60)
      before = el
    }
    // The forehead is free, the nape is covered down to the ears' lower end.
    expect(head.hairline(0)).toBeGreaterThan(15)
    expect(head.at(180, head.hairline(180))[1]).toBeLessThan(head.levels.earBottom + 0.01 * head.size)
    expect(head.hairline(90)).toBeGreaterThan(head.ears.top - 1)
  }
})

test('the same text grows the same hair, brows and lashes', () => {
  const { person } = PEOPLE.find(({ name }) => name === 'mei')!
  const one = buildFigure(person, model)
  const two = buildFigure(structuredClone(person), model)
  for (const name of ['hair', 'brows', 'lashes']) {
    const [a, b] = [partOf(one, name), partOf(two, name)]
    expect(b.positions).toEqual(a.positions)
    expect(b.colors).toEqual(a.colors)
    expect(b.index).toEqual(a.index)
    expect(b.weights).toEqual(a.weights)
  }
  // Another seed, other hair.
  const other = buildFigure({ ...person, seed: 99 }, model)
  expect(partOf(other, 'hair').positions).not.toEqual(partOf(one, 'hair').positions)
})

test('a bald person has brows and lashes and no hair part', () => {
  const figure = buildFigure({ hair: { style: 'bald' }, wear: [] }, model)
  expect(figure.parts.map((part) => part.name)).toEqual(['skin', 'eyes', 'teeth', 'tongue', 'brows', 'lashes'])
  expect(buildFigure({}, model).parts.map((part) => part.name)).toContain('hair')
})

test('hair has the colour the file gives it', () => {
  const figure = buildFigure({ hair: { style: 'bob', color: '#c02010' } }, model)
  const { colors } = partOf(figure, 'hair')
  let [r, g, b] = [0, 0, 0]
  for (let v = 0; v < colors.length; v += 3) {
    r += colors[v]!
    g += colors[v + 1]!
    b += colors[v + 2]!
  }
  expect(r).toBeGreaterThan(3 * g)
  expect(r).toBeGreaterThan(3 * b)
})

test('brows and lashes move with the face, all of their vertices', () => {
  for (const { person } of PEOPLE.slice(0, 3)) {
    const { facts } = growBody(person, model)
    for (const maker of [brows, lashes]) {
      const [part] = maker(facts, person).parts
      sound(part!, facts.skeleton.skinning.length)
      expect(part!.moving).toBe(part!.positions.length / 3)
    }
  }
  const figure = buildFigure({}, model)
  const heightOf = (name: string, mood: 'surprised' | 'asleep', pick: (ys: number[]) => number) => {
    const part = partOf(figure, name)
    const pose = restPose(figure)
    express(pose, mood)
    const now = shaped(part, pose.shapes)
    const ys = (from: ArrayLike<number>) => Array.from({ length: part.moving }, (_, v) => from[v * 3 + 1]!)
    return pick(ys(now)) - pick(ys(part.positions))
  }
  const mean = (ys: number[]) => ys.reduce((sum, y) => sum + y, 0) / ys.length
  // Surprise lifts the brows by millimetres; sleep brings the lashes down with the lids.
  expect(heightOf('brows', 'surprised', mean)).toBeGreaterThan(0.003)
  expect(heightOf('lashes', 'asleep', mean)).toBeLessThan(-0.003)
})

test('thicker brows are wider, and brows take their own colour', () => {
  const { facts } = growBody({}, model)
  const spanOf = (person: Person) => {
    const { positions } = brows(facts, person).parts[0]!
    let [low, high] = [Infinity, -Infinity]
    for (let v = 1; v < positions.length; v += 3) {
      low = Math.min(low, positions[v]!)
      high = Math.max(high, positions[v]!)
    }
    return high - low
  }
  expect(spanOf({ face: { brows: { thick: 2 } } })).toBeGreaterThan(spanOf({ face: { brows: { thick: -2 } } }))
  const green = brows(facts, { face: { brows: { color: '#10c020' } } }).parts[0]!
  const middle = Math.floor(green.colors.length / 6) * 3 + 3
  expect(green.colors[middle + 1]!).toBeGreaterThan(green.colors[middle]!)
})

test('long hair lies over the shirt and stays on it when the trunk and the head turn', () => {
  const person: Person = { body: { build: 'woman' }, hair: { style: 'long', length: 1 }, wear: [{ kind: 'shirt' }] }
  const figure = buildFigure(person, model)
  const { facts } = growBody(person, model)
  const [mine, shirt] = [partOf(figure, 'hair'), partOf(figure, 'shirt')]
  const head = headOf(facts)
  const wall = dressed(facts, head, [shirt]).worn
  const turned = POSES.twist(figure)
  const [hairThen, shirtThen] = [posed(figure, mine, turned), posed(figure, shirt, turned)]
  const between = (a: ArrayLike<number>, v: number, b: ArrayLike<number>, w: number) =>
    Math.hypot(a[v * 3]! - b[w * 3]!, a[v * 3 + 1]! - b[w * 3 + 1]!, a[v * 3 + 2]! - b[w * 3 + 2]!)
  let [through, parted, seen] = [0, 0, 0]
  for (let v = 0; v < mine.positions.length / 3; v += 5) {
    const y = mine.positions[v * 3 + 1]!
    if (y > head.levels.neck - 0.05) continue
    seen++
    const [x, z] = [mine.positions[v * 3]! - head.centre[0], mine.positions[v * 3 + 2]! - head.centre[2]]
    if (Math.hypot(x, z) < wall((Math.atan2(x, z) * 180) / Math.PI, y)) through++
    let near = 0
    for (let w = 1; w < shirt.positions.length / 3; w++) {
      if (between(mine.positions, v, shirt.positions, w) < between(mine.positions, v, shirt.positions, near)) near = w
    }
    parted = Math.max(
      parted,
      Math.abs(between(hairThen, v, shirtThen, near) - between(mine.positions, v, shirt.positions, near)),
    )
  }
  expect(seen).toBeGreaterThan(200)
  expect(through).toBeLessThan(0.01 * seen)
  // By height alone it was 13 cm: the hair of one side was drawn through the shoulder.
  expect(parted).toBeLessThan(0.04)
})

test('hair on the skull stays there when the head is tilted and turned', () => {
  for (const [style, size] of [
    ['long', 1],
    ['long', 1.5],
    ['bob', 1],
  ] as const) {
    const person: Person = { hair: { style, length: 1 }, style: { head: size }, wear: [] }
    const figure = buildFigure(person, model)
    const mine = partOf(figure, 'hair')
    const head = headOf(growBody(person, model).facts)
    const { joints, skinning } = figure.skeleton
    const bone = skinning.findIndex(({ follows, driver }) => joints[follows]!.name === 'head' && driver < 0)
    // The same hair as if all of it went with the skull.
    const skull = {
      ...mine,
      joints: new Uint8Array(mine.joints.length).fill(bone),
      weights: mine.weights.map((_, i) => (i % 4 ? 0 : 255)),
    }
    const on: number[] = []
    for (let v = 0; v < mine.positions.length / 3; v++) {
      const { az, el, r } = head.toward([
        mine.positions[v * 3]!,
        mine.positions[v * 3 + 1]!,
        mine.positions[v * 3 + 2]!,
      ])
      if (el > head.hairline(az) - 1 && r < head.skull(az, el) + 0.012 * size) on.push(v)
    }
    expect(on.length).toBeGreaterThan(1000)
    let most = 0
    for (const [up, around] of [
      [-25, 0],
      [30, 0],
      [-15, 60],
    ] as const) {
      const pose = restPose(figure)
      turn(figure, pose, 'neck', about([0, 1, 0], around / 2))
      turn(figure, pose, 'head', times(about([0, 1, 0], around / 2), about([1, 0, 0], up)))
      const [now, still] = [posed(figure, mine, pose), posed(figure, skull, pose)]
      for (const v of on) {
        most = Math.max(most, ...[0, 1, 2].map((axis) => Math.abs(now[v * 3 + axis]! - still[v * 3 + axis]!)))
      }
    }
    expect(most).toBeLessThan(0.003)
  }
})

test('hair with fields that are there and undefined is the usual one', () => {
  const nothing = { hair: { style: undefined, length: undefined, color: undefined } } as unknown as Person
  expect(buildFigure(nothing, model)).toEqual(buildFigure({}, model))
})
