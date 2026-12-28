import { expect, test } from 'bun:test'
import { type MeshStandardMaterial, type SkinnedMesh, Vector3 } from 'three'
import { buildFigure, express, jointsOf, posed, POSES } from '../src/figure'
import { JOINTS } from '../src/model'
import { figureObject } from '../src/three'
import { model } from './body'

const figure = buildFigure({ body: { build: 'woman' }, style: { head: 1.2 }, wear: [] }, model)

test('a figure is one skinned mesh a part on 88 flat bones', () => {
  const thing = figureObject(figure)
  const meshes = thing.object.children.filter((child): child is SkinnedMesh => (child as SkinnedMesh).isSkinnedMesh)
  // The body's own parts come first; what the makers add (hair, brows, lashes) follows.
  expect(meshes.slice(0, 4).map((mesh) => mesh.name)).toEqual(['skin', 'eyes', 'teeth', 'tongue'])
  expect(meshes[0]!.skeleton.bones).toHaveLength(88)
  expect(new Set(meshes.map((mesh) => mesh.skeleton)).size).toBe(1)
  for (const bone of meshes[0]!.skeleton.bones) expect(bone.parent).toBe(thing.object)
  expect((meshes[0]!.material as MeshStandardMaterial).flatShading).toBe(false)
  thing.dispose()
  const flat = figureObject(figure, { shading: 'flat' })
  expect(((flat.object.children.at(-1) as SkinnedMesh).material as MeshStandardMaterial).flatShading).toBe(true)
  flat.dispose()
})

test('three.js puts every vertex where the pose has it', () => {
  const thing = figureObject(figure)
  const pose = POSES.squat(figure)
  express(pose, 'laugh')
  thing.applyPose(pose)
  thing.object.updateMatrixWorld(true)
  const at = new Vector3()
  let worst = 0
  figure.parts.forEach((part, i) => {
    const mesh = thing.object.children.find((child) => child.name === part.name) as SkinnedMesh
    const want = posed(figure, part, pose)
    for (let v = i; v < want.length / 3; v += 37) {
      mesh.getVertexPosition(v, at)
      worst = Math.max(worst, at.distanceTo(new Vector3(want[v * 3], want[v * 3 + 1], want[v * 3 + 2])))
    }
  })
  expect(worst).toBeLessThan(2e-5)
  thing.dispose()
})

test('free cloth has bones of its own, and three.js puts it where the pose has it', () => {
  const dressed = buildFigure(
    { wear: [{ kind: 'skirt', length: 1 }, { kind: 'jacket', open: true, length: 1 }, { kind: 'boots' }] },
    model,
  )
  const thing = figureObject(dressed)
  const skirt = thing.object.children.find((child) => child.name === 'skirt') as SkinnedMesh
  expect(skirt.skeleton.bones).toHaveLength(dressed.skeleton.skinning.length)
  expect(dressed.skeleton.skinning.length).toBeGreaterThan(88)
  const at = new Vector3()
  for (const name of ['squat', 'stride', 'sit'] as const) {
    const pose = POSES[name](dressed)
    thing.applyPose(pose)
    thing.object.updateMatrixWorld(true)
    let worst = 0
    for (const part of dressed.parts.filter((one) => one.name === 'skirt' || one.name === 'jacket')) {
      const mesh = thing.object.children.find((child) => child.name === part.name) as SkinnedMesh
      const want = posed(dressed, part, pose)
      for (let v = 0; v < want.length / 3; v += 11) {
        mesh.getVertexPosition(v, at)
        worst = Math.max(worst, at.distanceTo(new Vector3(want[v * 3], want[v * 3 + 1], want[v * 3 + 2])))
      }
    }
    expect(worst).toBeLessThan(2e-5)
  }
  thing.dispose()
})

test('a joint to hang things on moves with the pose', () => {
  const thing = figureObject(figure)
  const hand = thing.joint('right_hand')
  expect(thing.joint('right_hand')).toBe(hand)
  const pose = POSES['arms-up'](figure)
  thing.applyPose(pose)
  thing.object.updateMatrixWorld(true)
  const places = jointsOf(figure, pose)
  const j = JOINTS.indexOf('right_hand')
  const want = new Vector3(places[j * 3], places[j * 3 + 1], places[j * 3 + 2])
  expect(hand.getWorldPosition(new Vector3()).distanceTo(want)).toBeLessThan(1e-6)
  expect(want.y).toBeGreaterThan(figure.measures.height)
  expect(() => thing.joint('tail' as never)).toThrow(/no joint "tail"/)
  thing.dispose()
})

test('a face shape gives new places and new normals', () => {
  const thing = figureObject(figure)
  const skin = thing.object.children.find((child) => child.name === 'skin') as SkinnedMesh
  const before = Float32Array.from(skin.geometry.getAttribute('position').array)
  const normals = Float32Array.from(skin.geometry.getAttribute('normal').array)
  const pose = POSES.a(figure)
  express(pose, 'surprised')
  thing.applyPose(pose)
  const now = skin.geometry.getAttribute('position').array
  let moved = 0
  let turned = 0
  for (let i = 0; i < before.length; i++) {
    if (Math.abs(now[i]! - before[i]!) > 1e-4) moved++
    if (Math.abs(skin.geometry.getAttribute('normal').array[i]! - normals[i]!) > 1e-2) turned++
  }
  expect(moved).toBeGreaterThan(1000)
  expect(turned).toBeGreaterThan(300)
  // Past the face nothing is touched.
  expect(now[before.length - 1]).toBe(before[before.length - 1]!)
  express(pose, 'calm')
  thing.applyPose(pose)
  expect(Float32Array.from(skin.geometry.getAttribute('position').array)).toEqual(before)
  thing.dispose()
})

test('normals stay normals however often the face moves', () => {
  const thing = figureObject(figure)
  const skin = thing.object.children.find((child) => child.name === 'skin') as SkinnedMesh
  const pose = POSES.stand(figure)
  for (let turn = 0; turn < 40; turn++) {
    express(pose, turn % 2 ? 'laugh' : 'sad', 0.5 + turn / 80)
    thing.applyPose(pose)
  }
  const normal = skin.geometry.getAttribute('normal').array as Float32Array
  let worst = 0
  for (let v = 0; v < normal.length; v += 3) {
    worst = Math.max(worst, Math.abs(Math.hypot(normal[v]!, normal[v + 1]!, normal[v + 2]!) - 1))
  }
  expect(worst).toBeLessThan(1e-3)
  thing.dispose()
})
