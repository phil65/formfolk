import { expect, test } from 'bun:test'
import type { SkinnedMesh } from 'three'
import { createActor } from '../src/act'
import {
  buildFigure,
  express,
  type Figure,
  gunzip,
  gzip,
  packFigure,
  packShapes,
  posed,
  POSES,
  unpackFigure,
} from '../src/figure'
import { figureObject } from '../src/three'
import { bodyBytes, model } from './body'

const anna = buildFigure(
  {
    name: 'Anna',
    body: { build: 'woman', height: 1.68 },
    hair: { style: 'bob' },
    wear: [{ kind: 'shirt' }, { kind: 'skirt' }, { kind: 'boots' }],
    manner: 'lively',
  },
  model,
)
const packed = packFigure(anna)
const back = unpackFigure(packed)

/** The largest difference between two lists of numbers. */
function apart(a: ArrayLike<number>, b: ArrayLike<number>): number {
  expect(a.length).toBe(b.length)
  let worst = 0
  for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i]! - b[i]!))
  return worst
}

test('a figure read back is the figure that was packed', () => {
  expect(back.name).toBe('Anna')
  expect(back.model).toBe(anna.model)
  expect(back.manner).toBe('lively')
  // To the last bit: an actor works from these.
  expect(back.measures).toEqual(anna.measures)
  expect(back.skeleton).toEqual(anna.skeleton)
  expect(back.parts.map((part) => part.name)).toEqual(anna.parts.map((part) => part.name))
  anna.parts.forEach((part, i) => {
    const read = back.parts[i]!
    expect(read.material).toEqual(part.material)
    expect(read.moving).toBe(part.moving)
    for (const key of ['colors', 'joints', 'weights', 'index'] as const) {
      expect(read[key].constructor).toBe(part[key].constructor)
      expect(apart(read[key], part[key]), `${part.name} ${key}`).toBe(0)
    }
    // Half a step of 0.05 mm, and what a float of 2 m cannot tell apart.
    expect(apart(read.positions, part.positions), part.name).toBeLessThan(0.0000251)
    expect(apart(read.normals, part.normals), part.name).toBeLessThan(0.5 / 127 + 1e-6)
    expect(read.shapes.map(({ shape }) => shape)).toEqual(part.shapes.map(({ shape }) => shape))
    part.shapes.forEach((shape, s) => {
      expect(apart(read.shapes[s]!.vertices, shape.vertices)).toBe(0)
      expect(apart(read.shapes[s]!.deltas, shape.deltas)).toBeLessThan(0.0000051)
    })
  })
})

test('the same figure gives the same bytes, and reading changes nothing more', () => {
  expect(packFigure(anna)).toEqual(packed)
  expect(packFigure(back)).toEqual(packed)
  expect(packFigure(unpackFigure(packFigure(back)))).toEqual(packed)
})

/** A figure small enough to know its bytes: one triangle on one joint, with one face shape. */
const tiny: Figure = {
  name: 'Dot',
  model: 'test',
  // Out of order: the bytes must not depend on it.
  measures: { soleHeight: 0, height: 1.7, eyeHeight: 1.6 } as never,
  manner: 'calm',
  skeleton: {
    joints: [{ name: 'hips', parent: -1, rest: [0, 0.9, 0.1 + 0.2], axis: [0, 1, 0] }],
    skinning: [{ follows: 0, driver: -1, fraction: 1 / 3 }],
  },
  parts: [
    {
      name: 'skin',
      material: { kind: 'skin', roughness: 0.62 },
      positions: new Float32Array([0, 1, 0, 0.1, 1.2, 0, -0.3, 0.004, 0.25]),
      normals: new Float32Array([0, 0, 1, 0, 0.6, 0.8, 1, 0, 0]),
      colors: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]),
      joints: new Uint8Array(12),
      weights: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]),
      index: new Uint32Array([0, 1, 2]),
      moving: 2,
      shapes: [{ shape: 5, vertices: new Uint16Array([1]), deltas: new Float32Array([0.001, -0.002, 0.0305]) }],
    },
  ],
}

test('the bytes are these in every engine', () => {
  const bytes = packFigure(tiny)
  expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe('FFIG')
  expect(bytes.length % 4).toBe(0)
  // Each byte with its place: whoever changes the format changes this number and the version with it.
  let check = 0
  bytes.forEach((byte, i) => (check = (check + byte * (i + 1)) % 1000000007))
  expect([bytes.length, check]).toEqual([508, 7948326])
  const read = unpackFigure(bytes)
  expect(read.skeleton).toEqual(tiny.skeleton)
  expect(Object.keys(read.measures)).toEqual(['eyeHeight', 'height', 'soleHeight'])
  expect(Array.from(read.parts[0]!.index)).toEqual([0, 1, 2])
  expect(read.parts[0]!.shapes[0]!.shape).toBe(5)
  expect(read.parts[0]!.shapes[0]!.deltas[2]).toBeCloseTo(0.0305, 6)
})

test('somebody far from the middle is packed in larger steps instead of wrapping around', () => {
  const far = structuredClone(tiny)
  far.parts[0]!.positions[4] = 3.5
  const read = unpackFigure(packFigure(far))
  expect(read.parts[0]!.positions[4]).toBeCloseTo(3.5, 4)
  expect(read.parts[0]!.positions[7]).toBeCloseTo(0.004, 4)
  expect(packFigure(read)).toEqual(packFigure(far))
})

test('an actor does the same with both, to the last bit', () => {
  const told = [anna, back].map((figure) => {
    const actor = createActor(figure)
    const there = actor.go({ at: 0, to: [1.5, 0, 2], gait: 'stroll' })
    actor.feel('happy', 0.8, { at: 1 })
    actor.gesture('wave', { at: there })
    actor.sit({ at: there + 2 })
    actor.look([0, 1.5, 5], { at: 0.5 })
    return actor
  })
  for (const second of [0, 0.4, 1.3, 2.9, 4.2, 7.5]) {
    const [a, b] = told.map((actor) => actor.poseAt(second))
    expect(b!.root).toEqual(a!.root)
    expect(b!.turns).toEqual(a!.turns)
    expect(b!.shapes).toEqual(a!.shapes)
  }
})

test('the joints of free cloth come back as they were', () => {
  const cloth = anna.skeleton.skinning.filter(({ drape }) => drape)
  expect(cloth.length).toBeGreaterThan(0)
  expect(back.skeleton.skinning).toEqual(anna.skeleton.skinning)
  const header = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset).getUint32(8, true)
  const bare = buildFigure({ wear: [{ kind: 'trousers' }] }, model)
  expect(bare.skeleton.skinning.some(({ drape }) => drape)).toBe(false)
  expect(header(packFigure(bare))).toBeLessThan(header(packed))
})

test('three.js draws both alike', () => {
  const pose = POSES.squat(anna)
  express(pose, 'laugh')
  anna.parts.forEach((part, i) => {
    expect(apart(posed(back, back.parts[i]!, pose), posed(anna, part, pose)), part.name).toBeLessThan(0.00005)
  })
  const [first, second] = [anna, back].map((figure) => figureObject(figure))
  const meshes = (thing: typeof first) =>
    thing!.object.children.filter((child): child is SkinnedMesh => (child as SkinnedMesh).isSkinnedMesh)
  expect(meshes(second).map((mesh) => mesh.name)).toEqual(meshes(first).map((mesh) => mesh.name))
  expect(meshes(second)[0]!.skeleton.bones).toHaveLength(meshes(first)[0]!.skeleton.bones.length)
  second!.applyPose(pose)
  first!.dispose()
  second!.dispose()
})

test('without a face: no shapes, a third fewer bytes, the body as before', () => {
  const still = packFigure(anna, { face: false })
  expect(still.length).toBeLessThan(packed.length * 0.7)
  const read = unpackFigure(still)
  for (const part of read.parts) {
    expect(part.shapes).toEqual([])
    expect(part.moving).toBe(0)
  }
  expect(read.parts[0]!.positions).toEqual(back.parts[0]!.positions)
  const thing = figureObject(read)
  const pose = POSES.stand(read)
  express(pose, 'laugh')
  thing.applyPose(pose)
  thing.dispose()
})

test('face shapes once for many people', () => {
  const shapes = packShapes(buildFigure({}, model))
  expect(String.fromCharCode(...shapes.subarray(0, 4))).toBe('FFSH')
  const light = packFigure(anna, { shapes })
  // Skin, teeth and tongue move alike in everybody; Anna's brows and lashes are her own.
  expect(light.length).toBeLessThan(packed.length * 0.7)
  expect(packFigure(unpackFigure(light, shapes))).toEqual(packed)
  expect(() => unpackFigure(light)).toThrow(/packed apart.*unpackFigure\(bytes, shapes\)/)
  expect(() => unpackFigure(light, packShapes(tiny))).toThrow(/not the shapes this figure was packed with/)
  expect(() => unpackFigure(light, packed)).toThrow(/not packed face shapes \(it is a packed figure\)/)
  // A large head moves further: its shapes are its own, and it needs nothing handed in.
  const pip = buildFigure({ style: { head: 1.3 }, wear: [], hair: { style: 'bald' } }, model)
  const own = packFigure(pip, { shapes })
  expect(own.length).toBeGreaterThan(light.length)
  expect(unpackFigure(own).parts[0]!.shapes).toHaveLength(pip.parts[0]!.shapes.length)
})

test('what is no figure is told so, with what to hand in', async () => {
  expect(() => unpackFigure(new Uint8Array(0))).toThrow(/not a packed figure.*packFigure\(figure\)/)
  expect(() => unpackFigure(new TextEncoder().encode('name: Anna'))).toThrow(/starts with "name".*buildFigure/)
  expect(() => unpackFigure('FFIG' as never)).toThrow(/Uint8Array/)
  expect(() => unpackFigure(bodyBytes)).toThrow(/gzipped/)
  expect(() => unpackFigure(packShapes(anna))).toThrow(/it is packed face shapes/)
  const body = await gunzip(bodyBytes)
  expect(() => unpackFigure(body)).toThrow(/it is the body all people grow from/)
  const newer = packed.slice()
  newer[4] = 2
  expect(() => unpackFigure(newer)).toThrow(/version 2, this formfolk reads version 1/)
  expect(() => unpackFigure(packed.subarray(0, 8))).toThrow(/cut off/)
  expect(() => unpackFigure(packed.subarray(0, 600))).toThrow(/cut off in its header/)
  expect(() => unpackFigure(packed.subarray(0, packed.length - 4))).toThrow(/cut off in the face shapes of "lashes"/)
  const longer = new Uint8Array(packed.length + 4)
  longer.set(packed)
  expect(() => unpackFigure(longer)).toThrow(/4 bytes too many/)
  // A triangle that points at a vertex that is not there.
  const bytes = packFigure(tiny)
  const wrong = structuredClone(tiny)
  wrong.parts[0]!.index[2] = 7
  expect(() => unpackFigure(packFigure(wrong))).toThrow(/"skin".*a triangle with a vertex it has not/)
  expect(unpackFigure(bytes).parts).toHaveLength(1)
  // One that would wrap around to a vertex that is there.
  const wrapped = structuredClone(tiny)
  wrapped.parts[0]!.index[2] = 65536
  expect(() => packFigure(wrapped)).toThrow(/"skin".*a triangle with a vertex it has not/)
  // A step that is no number.
  const text = new TextDecoder('latin1').decode(bytes)
  const at = text.indexOf('"step":') + 7
  const end = text.indexOf(',', at)
  const stepless = bytes.slice()
  stepless.set(new TextEncoder().encode(`"${'0'.repeat(end - at - 2)}"`), at)
  expect(() => unpackFigure(stepless)).toThrow(/"skin".*no step for its places/)
})

test('bytes sit anywhere in their buffer', () => {
  const room = new Uint8Array(packed.length + 3)
  room.set(packed, 3)
  expect(packFigure(unpackFigure(room.subarray(3)))).toEqual(packed)
})

test('gzipped for the way: about half, and back', async () => {
  const zipped = await gzip(packed)
  expect(zipped.length).toBeLessThan(packed.length * 0.6)
  expect(await gunzip(zipped)).toEqual(packed)
  expect(await gunzip(packed)).toBe(packed)
  expect(() => unpackFigure(zipped)).toThrow(/gzipped.*await gunzip\(bytes\)/)
})

test('tampered headers and non-finite coordinates are refused', () => {
  const repackHeader = (bytes: Uint8Array, mutate: (header: Record<string, unknown>) => void): Uint8Array => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const len = view.getUint32(8, true)
    const header = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + len))) as Record<string, unknown>
    mutate(header)
    const text = new TextEncoder().encode(JSON.stringify(header))
    const pad = (text.length + 3) & ~3
    const rest = bytes.subarray(12 + len)
    const out = new Uint8Array(12 + pad + rest.length)
    out.set(bytes.subarray(0, 12), 0)
    out.fill(0x20, 12, 12 + pad)
    out.set(text, 12)
    new DataView(out.buffer).setUint32(8, pad, true)
    out.set(rest, 12 + pad)
    return out
  }

  // Self-cyclic / forward drape.on is rejected.
  expect(() =>
    unpackFigure(
      repackHeader(packed, (h) => {
        const drapes = h.drapes as [number, { on: number }][]
        drapes[0]![1].on = drapes[0]![0]
      }),
    ),
  ).toThrow(/hangs cloth on a joint it has not/)

  // Cloth that nothing pushes, or a line without a length, would stand nowhere.
  type Line = { from: number; to: number; less?: number }
  const spoiled: ((lines: Line[]) => Line[])[] = [
    () => [],
    (lines) => lines.map((line) => ({ ...line, to: line.from })),
    (lines) => lines.map(({ less: _less, ...line }) => line),
  ]
  for (const spoil of spoiled) {
    const bytes = repackHeader(packed, (h) => {
      const drape = (h.drapes as [number, { lines: Line[] }][])[0]![1]
      drape.lines = spoil(drape.lines)
    })
    expect(() => unpackFigure(bytes)).toThrow(/no line of some length pushes/)
  }

  // Mismatched parents length is rejected.
  expect(() =>
    unpackFigure(
      repackHeader(packFigure(tiny), (h) => {
        ;(h.joints as { parents: number[] }).parents = []
      }),
    ),
  ).toThrow(/mismatched joint lists/)

  // Negative shape count cancelling positive count is rejected.
  expect(() =>
    unpackFigure(
      repackHeader(packFigure(tiny), (h) => {
        const parts = h.parts as { shapes: { table: [number, number][] } }[]
        parts[0]!.shapes.table = [
          [0, 2],
          [1, -1],
        ]
      }),
    ),
  ).toThrow(/invalid face shape count/)

  // Non-finite inline shape step is rejected.
  expect(() =>
    unpackFigure(
      repackHeader(packFigure(tiny), (h) => {
        const parts = h.parts as { shapes: { step: number } }[]
        parts[0]!.shapes.step = 0
      }),
    ),
  ).toThrow(/no step for its face shapes/)

  // Truncated alignment padding is reported as cut off, not negative extra bytes.
  const tinyBytes = packFigure(tiny)
  expect(() => unpackFigure(tinyBytes.subarray(0, tinyBytes.length - 2))).toThrow(/cut off/)

  // Non-finite position fails cleanly at pack time.
  const bad = structuredClone(tiny)
  bad.parts[0]!.positions[0] = Infinity
  expect(() => packFigure(bad)).toThrow(/NaN or Infinity/)
})
