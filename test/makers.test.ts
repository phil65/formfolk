import { afterEach, beforeEach, expect, test } from 'bun:test'
import {
  type BodyFacts,
  buildFigure,
  nearestSkin,
  partOn,
  posed,
  POSES,
  restPose,
  shaped,
  turn,
  about,
} from '../src/figure'
import { type Maker, MAKERS } from '../src/figure/build'
import { LIMBS, SHAPES } from '../src/model'
import { chance } from '../src/person'
import { model } from './body'

// These tests try makers of their own on a bare body: the usual ones (hair, brows, lashes) step aside meanwhile.
const usual = [...MAKERS]
beforeEach(() => {
  MAKERS.length = 0
})
afterEach(() => {
  MAKERS.splice(0, MAKERS.length, ...usual)
})

/** The skin of a region as a part of its own, `off` metres over the skin. */
function shell(facts: BodyFacts, name: string, inside: (vertex: number) => boolean, off: number) {
  const chosen: number[] = []
  const at = new Map<number, number>()
  for (let v = 0; v < facts.positions.length / 3; v++) {
    if (!inside(v)) continue
    at.set(v, chosen.length)
    chosen.push(v)
  }
  const positions = Float32Array.from(
    chosen.flatMap((v) => [0, 1, 2].map((a) => facts.positions[v * 3 + a]! + off * facts.normals[v * 3 + a]!)),
  )
  const index: number[] = []
  const hidden = new Uint8Array(facts.index.length / 3)
  for (let t = 0; t < facts.index.length; t += 3) {
    const corners = [facts.index[t]!, facts.index[t + 1]!, facts.index[t + 2]!]
    if (!corners.every((v) => at.has(v))) continue
    index.push(...corners.map((v) => at.get(v)!))
    hidden[t / 3] = 1
  }
  const part = partOn(facts, {
    name,
    material: { kind: 'cloth', roughness: 0.8 },
    positions,
    index: Uint32Array.from(index),
    color: [40, 60, 90],
    follows: Uint32Array.from(chosen),
  })
  return { part, hidden, chosen }
}

test('a maker adds a part that moves with the skin, hides what it covers and lifts the person', () => {
  const neck = LIMBS.indexOf('neck')
  const collar: Maker = (facts) => {
    const { part, hidden } = shell(facts, 'collar', (v) => facts.limb[v] === neck && facts.along[v]! > 0.3, 0.003)
    return { parts: [part], hidden, lift: 0.02 }
  }
  const bare = buildFigure({ wear: [] }, model)
  MAKERS.push(collar)
  const figure = buildFigure({ wear: [] }, model)
  expect(figure.parts.map((part) => part.name)).toEqual(['skin', 'eyes', 'teeth', 'tongue', 'collar'])
  const part = figure.parts[4]!
  expect(part.index.length).toBeGreaterThan(300)
  expect(part.colors.subarray(0, 3)).toEqual(Uint8Array.of(40, 60, 90))
  expect(figure.parts[0]!.index.length).toBe(bare.parts[0]!.index.length - part.index.length)
  // On soles of 2 cm: everything is higher, the measures are the body's.
  expect(figure.measures.soleHeight).toBeCloseTo(0.02, 6)
  expect(figure.measures.height).toBe(bare.measures.height)
  expect(figure.measures.eyeHeight).toBeCloseTo(bare.measures.eyeHeight + 0.02, 6)
  expect(figure.parts[0]!.positions[1]).toBeCloseTo(bare.parts[0]!.positions[1]! + 0.02, 6)
  expect(part.positions[1]).toBeGreaterThan(1.4)
  expect(figure.skeleton.joints[0]!.rest[1]).toBeCloseTo(bare.skeleton.joints[0]!.rest[1] + 0.02, 6)

  // With the head turned and the knees bent, the collar is still 3 mm over the skin it follows.
  const pose = POSES.squat(figure)
  turn(figure, pose, 'neck', about([0, 1, 0], 40))
  const follows = nearestSkin(
    { ...({} as BodyFacts), positions: bare.parts[0]!.positions },
    part.positions.map((x, i) => (i % 3 === 1 ? x - 0.02 : x)),
  )
  const skin = posed(figure, { ...figure.parts[0]!, index: bare.parts[0]!.index }, pose)
  const now = posed(figure, part, pose)
  let worst = 0
  follows.forEach((v, i) => {
    const d = Math.sqrt([0, 1, 2].reduce((sum, a) => sum + (now[i * 3 + a]! - skin[v * 3 + a]!) ** 2, 0))
    worst = Math.max(worst, Math.abs(d - 0.003))
  })
  expect(worst).toBeLessThan(0.001)
})

test('what lies on the face moves with the face', () => {
  const beard: Maker = (facts) => ({
    parts: [shell(facts, 'beard', (v) => facts.groups.chin_region[v] === 1, 0.004).part],
  })
  MAKERS.push(beard)
  const figure = buildFigure({ style: { head: 1.2 }, wear: [] }, model)
  const part = figure.parts.at(-1)!
  expect(part.name).toBe('beard')
  expect(part.moving).toBe(part.positions.length / 3)
  const pose = restPose(figure)
  pose.shapes[SHAPES.indexOf('jaw_drop')] = 1
  const now = shaped(part, pose.shapes)
  const drops = Array.from({ length: part.moving }, (_, v) => part.positions[v * 3 + 1]! - now[v * 3 + 1]!).sort(
    (a, b) => a - b,
  )
  expect(drops[drops.length >> 1]!).toBeGreaterThan(0.02)
  // As far as the skin under it.
  const skin = figure.parts[0]!
  const under = shaped(skin, pose.shapes)
  const follows = nearestSkin({ ...({} as BodyFacts), positions: skin.positions }, part.positions)
  let worst = 0
  follows.forEach((v, i) => {
    worst = Math.max(
      worst,
      Math.abs(part.positions[i * 3 + 1]! - now[i * 3 + 1]! - (skin.positions[v * 3 + 1]! - under[v * 3 + 1]!)),
    )
  })
  expect(worst).toBeLessThan(1e-6)
})

test('the nearest skin vertex is the nearest', () => {
  const { positions } = buildFigure({ wear: [] }, model).parts[0]!
  const facts = { positions } as BodyFacts
  const points = Float32Array.from({ length: 60 * 3 }, (_, i) =>
    i % 3 === 1 ? 1.9 * chance('y', i) - 0.1 : 0.8 * chance('xz', i) - 0.4,
  )
  const found = nearestSkin(facts, points)
  for (let p = 0; p < 60; p++) {
    let least = Infinity
    for (let v = 0; v < positions.length / 3; v++) {
      least = Math.min(
        least,
        [0, 1, 2].reduce((sum, a) => sum + (positions[v * 3 + a]! - points[p * 3 + a]!) ** 2, 0),
      )
    }
    const got = [0, 1, 2].reduce((sum, a) => sum + (positions[found[p]! * 3 + a]! - points[p * 3 + a]!) ** 2, 0)
    expect(got).toBe(least)
  }
  expect(() => nearestSkin(facts, points, () => false)).toThrow(/no skin vertex/)
})
