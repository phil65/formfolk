import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  FrontSide,
  Group,
  type Material,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
  Skeleton,
  SkinnedMesh,
} from 'three'
import { pivotOf, placed, restPose } from '../figure/pose.js'
import type { Figure, Part, Pose } from '../figure/types.js'
import { type JointName, JOINTS, SHAPES } from '../model/names.js'
import { hasInk, inkOf, inkShapes, paintOf } from './toon.js'

export interface FigureObjectOptions {
  /** Your own material for a part; without an answer it gets the usual one. */
  material?: (part: Part) => Material | undefined
  /**
   * `flat` shows every triangle, as low-poly models do; `toon` draws flat colours with one hard step from light to shade
   * and an ink line around every part; default `smooth`.
   */
  shading?: 'smooth' | 'flat' | 'toon'
  /**
   * How wide the ink of `toon` is, in pixels of the page, or of the render target if you draw into one; default 2, and 0
   * is none. A part with your own material has it too, unless that is transparent or not visible when you hand it in.
   */
  ink?: number
}

export interface FigureObject {
  object: Group
  /** Turns the joints and moves the face. */
  applyPose(pose: Pose): void
  /** Moves with a joint: for things in a hand or on a head. */
  joint(name: JointName): Object3D
  /** Frees what `figureObject` made: shapes and its own materials. */
  dispose(): void
}

/** sRGB bytes as the linear numbers three.js takes vertex colours in. */
const LINEAR = Float32Array.from({ length: 256 }, (_, byte) => {
  const c = byte / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

interface Face {
  part: Part
  geometry: BufferGeometry
  /** Amounts the positions were last made for. */
  shown: Float32Array
  /** The triangles around moving vertices, the vertices whose normals they make, and 1 for each of those. */
  triangles: Uint32Array
  around: Uint32Array
  inside: Uint8Array
  /** Lets the ink follow, where it has shapes of its own. */
  reink?: (() => void) | undefined
}

/** The triangles that touch a moving vertex, and all vertices whose every triangle is among them. */
function movingRegion(part: Part): { triangles: Uint32Array; around: Uint32Array; inside: Uint8Array } {
  const moves = new Uint8Array(part.positions.length / 3)
  for (const { vertices } of part.shapes) for (const v of vertices) moves[v] = 1
  const near = Uint8Array.from(moves)
  const { index } = part
  for (let t = 0; t < index.length; t += 3) {
    if (moves[index[t]!] || moves[index[t + 1]!] || moves[index[t + 2]!]) {
      near[index[t]!] = near[index[t + 1]!] = near[index[t + 2]!] = 1
    }
  }
  const triangles: number[] = []
  for (let t = 0; t < index.length; t += 3) {
    if (near[index[t]!] || near[index[t + 1]!] || near[index[t + 2]!]) triangles.push(t)
  }
  const around: number[] = []
  near.forEach((is, v) => {
    if (is) around.push(v)
  })
  return { triangles: Uint32Array.from(triangles), around: Uint32Array.from(around), inside: near }
}

/** Rest positions plus the face shapes, and new normals where they moved something. */
function reshape(face: Face, shapes: Float32Array): void {
  const { part, geometry, triangles, around, inside } = face
  const position = geometry.getAttribute('position') as BufferAttribute
  const normal = geometry.getAttribute('normal') as BufferAttribute
  const at = position.array as Float32Array
  const n = normal.array as Float32Array
  for (const v of around) {
    at[v * 3] = part.positions[v * 3]!
    at[v * 3 + 1] = part.positions[v * 3 + 1]!
    at[v * 3 + 2] = part.positions[v * 3 + 2]!
    n[v * 3] = n[v * 3 + 1] = n[v * 3 + 2] = 0
  }
  for (const { shape, vertices, deltas } of part.shapes) {
    const amount = shapes[shape]!
    if (amount === 0) continue
    for (let i = 0; i < vertices.length; i++) {
      const v = vertices[i]! * 3
      at[v]! += amount * deltas[i * 3]!
      at[v + 1]! += amount * deltas[i * 3 + 1]!
      at[v + 2]! += amount * deltas[i * 3 + 2]!
    }
  }
  const { index } = part
  for (const t of triangles) {
    const a = index[t]! * 3
    const b = index[t + 1]! * 3
    const c = index[t + 2]! * 3
    const ux = at[b]! - at[a]!
    const uy = at[b + 1]! - at[a + 1]!
    const uz = at[b + 2]! - at[a + 2]!
    const vx = at[c]! - at[a]!
    const vy = at[c + 1]! - at[a + 1]!
    const vz = at[c + 2]! - at[a + 2]!
    const x = uy * vz - uz * vy
    const y = uz * vx - ux * vz
    const z = ux * vy - uy * vx
    for (const v of [a, b, c]) {
      // A triangle at the rim has corners whose normals stay as they are.
      if (!inside[v / 3]) continue
      n[v]! += x
      n[v + 1]! += y
      n[v + 2]! += z
    }
  }
  for (const v of around) {
    const length = Math.hypot(n[v * 3]!, n[v * 3 + 1]!, n[v * 3 + 2]!) || 1
    n[v * 3]! /= length
    n[v * 3 + 1]! /= length
    n[v * 3 + 2]! /= length
  }
  position.needsUpdate = true
  normal.needsUpdate = true
  face.reink?.()
  face.shown.set(shapes)
}

function geometryOf(part: Part): BufferGeometry {
  const geometry = new BufferGeometry()
  const count = part.positions.length / 3
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(part.positions), 3))
  geometry.setAttribute('normal', new BufferAttribute(Float32Array.from(part.normals), 3))
  geometry.setAttribute(
    'color',
    new BufferAttribute(
      Float32Array.from(part.colors, (byte) => LINEAR[byte]!),
      3,
    ),
  )
  geometry.setAttribute('skinIndex', new BufferAttribute(Uint16Array.from(part.joints), 4))
  geometry.setAttribute(
    'skinWeight',
    new BufferAttribute(
      Float32Array.from(part.weights, (w) => w / 255),
      4,
    ),
  )
  geometry.setIndex(new BufferAttribute(count > 65535 ? part.index : Uint16Array.from(part.index), 1))
  return geometry
}

/** The usual material of a part. */
function materialOf(part: Part, shading: FigureObjectOptions['shading']): Material {
  if (shading === 'toon') return paintOf(part)
  return new MeshStandardMaterial({
    vertexColors: true,
    roughness: part.material.roughness,
    metalness: 0,
    flatShading: shading === 'flat',
    side: part.material.doubleSided ? DoubleSide : FrontSide,
  })
}

/**
 * A figure as three.js objects: one skinned mesh for each part on one skeleton, and with `toon` more of them for its
 * ink. Its bones are flat: all of them hang on the group and `applyPose` writes where each is (design §10), so a twist
 * never reaches the next joint twice.
 */
export function figureObject(figure: Figure, options: FigureObjectOptions = {}): FigureObject {
  const { skinning } = figure.skeleton
  const object = new Group()
  object.name = figure.name ?? 'person'
  const bones = skinning.map(() => {
    const bone = new Bone()
    bone.matrixAutoUpdate = false
    object.add(bone)
    return bone
  })
  const inverses = skinning.map((_, d) => {
    const [x, y, z] = pivotOf(figure.skeleton, d)
    return new Matrix4().makeTranslation(-x, -y, -z)
  })
  const skeleton = new Skeleton(bones, inverses)
  const width = options.shading === 'toon' ? (options.ink ?? 2) : 0
  const ink = width > 0 ? inkOf(width) : undefined
  const own: Material[] = ink ? [ink] : []
  const faces: Face[] = []
  for (const part of figure.parts) {
    const geometry = geometryOf(part)
    let material = options.material?.(part)
    if (!material) {
      material = materialOf(part, options.shading)
      own.push(material)
    }
    const mesh = new SkinnedMesh(geometry, material)
    mesh.name = part.name
    mesh.frustumCulled = false
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.bind(skeleton, new Matrix4())
    object.add(mesh)
    let reink: Face['reink']
    // Behind glass, or around nothing, the ink would be a solid shape.
    if (ink && hasInk(part) && material.visible && !material.transparent) {
      const { shapes, again } = inkShapes(geometry, part)
      reink = again
      for (const shape of shapes) {
        const line = new SkinnedMesh(shape, ink)
        line.name = `${part.name} ink`
        line.frustumCulled = false
        // A pointer that looks for the figure finds its parts, not their outline.
        line.raycast = () => {}
        line.bind(skeleton, new Matrix4())
        object.add(line)
      }
    }
    if (part.shapes.length) {
      faces.push({ part, geometry, shown: new Float32Array(SHAPES.length), ...movingRegion(part), reink })
    }
  }
  const handles = new Map<number, Object3D>()

  const applyPose = (pose: Pose) => {
    const { places, turns, skin, spots } = placed(figure.skeleton, pose)
    skinning.forEach((_, d) => {
      const m = d * 9
      const p = d * 3
      bones[d]!.matrix.set(
        ...[skin[m]!, skin[m + 1]!, skin[m + 2]!, spots[p]!],
        ...[skin[m + 3]!, skin[m + 4]!, skin[m + 5]!, spots[p + 1]!],
        ...[skin[m + 6]!, skin[m + 7]!, skin[m + 8]!, spots[p + 2]!],
        ...[0, 0, 0, 1],
      )
      bones[d]!.matrixWorldNeedsUpdate = true
    })
    for (const [j, handle] of handles) {
      const m = j * 9
      handle.matrix.set(
        ...[turns[m]!, turns[m + 1]!, turns[m + 2]!, places[j * 3]!],
        ...[turns[m + 3]!, turns[m + 4]!, turns[m + 5]!, places[j * 3 + 1]!],
        ...[turns[m + 6]!, turns[m + 7]!, turns[m + 8]!, places[j * 3 + 2]!],
        ...[0, 0, 0, 1],
      )
      handle.matrixWorldNeedsUpdate = true
    }
    for (const face of faces) {
      let changed = false
      for (const { shape } of face.part.shapes) changed ||= face.shown[shape] !== pose.shapes[shape]
      if (changed) reshape(face, pose.shapes)
    }
    last = pose
  }
  let last: Pose | undefined
  applyPose(restPose(figure))

  return {
    object,
    applyPose,
    joint(name) {
      const j = JOINTS.indexOf(name)
      if (j < 0) throw new Error(`The figure has no joint "${name}".`)
      let handle = handles.get(j)
      if (!handle) {
        handle = new Object3D()
        handle.name = name
        handle.matrixAutoUpdate = false
        object.add(handle)
        handles.set(j, handle)
        if (last) applyPose(last)
      }
      return handle
    },
    dispose() {
      // Paint and ink share a shape: once each.
      const geometries = new Set<BufferGeometry>()
      for (const child of object.children) if (child instanceof SkinnedMesh) geometries.add(child.geometry)
      for (const shape of geometries) shape.dispose()
      for (const material of own) material.dispose()
      skeleton.dispose()
    },
  }
}
