import type { JointName } from './names.js'

/** The body all people grow from: `data/body.bin`, read by `readModel`. What is in it is internal. */
export interface Model {
  /** Changes whenever the data does: part of every cache key. */
  readonly id: string
}

/** A point that moves with the body: a mix of vertices or joints. */
export type Combo = readonly (readonly ['vertex' | 'joint', number, number])[]

export type MeasureDef =
  | { type: 'girth'; points: [number, number, number][]; u: number[]; w: number[] }
  | { type: 'span'; top: number[]; bottom: number[] }
  | { type: 'path'; segments: [Combo, Combo][] }

export interface ModelPart {
  name: 'skin' | 'eyes' | 'teeth' | 'tongue'
  start: number
  count: number
  /** How many of its vertices, the first ones, a face shape moves. */
  moving: number
  indexStart: number
  indexCount: number
}

/** Everything in the file, as arrays. Lengths are in metres once `step` is applied. */
export interface ModelData extends Model {
  step: number
  vertices: number
  parts: ModelPart[]
  /** x, y, z of every vertex in the A-pose of the average person. */
  positions: Float32Array
  index: Uint16Array
  modeNames: string[]
  /** `modes[(mode * vertices + vertex) * 3 + axis] * step`: what one deviation of a mode moves a vertex by. */
  modes: Int16Array
  /** The same for the 64 joints, in metres. */
  jointModes: Float32Array
  jointNames: readonly JointName[]
  parents: number[]
  joints: Float32Array
  /** The axis each bone twists about, in model axes. */
  axes: Float32Array
  skinning: { names: string[]; follows: number[]; driver: number[]; fraction: number[] }
  skinJoints: Uint8Array
  skinWeights: Uint8Array
  shapeNames: string[]
  shapes: { vertices: Uint16Array; deltas: Int16Array }[]
  groups: Map<string, Uint8Array>
  limbNames: string[]
  limb: Uint8Array
  along: Uint16Array
  around: Uint16Array
  measures: Record<string, MeasureDef>
  points: Record<string, Combo>
  fields: Record<string, [string, number, number][]>
  /** Worked out once and kept: what the solver needs of the modes. */
  cache: Map<string, unknown>
}

interface Block {
  type: 'int16' | 'uint16' | 'uint8' | 'float32'
  offset: number
  count: number
}

const KINDS = { int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array, float32: Float32Array }

async function unzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/**
 * The model from the bytes of `formfolk/body.bin`. The file is gzipped and is unpacked here, with the
 * `DecompressionStream` that Node, Bun and browsers have.
 */
export async function readModel(bytes: Uint8Array): Promise<Model> {
  const zipped = bytes[0] === 0x1f && bytes[1] === 0x8b
  const raw = zipped ? await unzip(bytes) : bytes
  const magic = String.fromCharCode(...raw.subarray(0, 4))
  if (magic !== 'FFBD')
    throw new Error(
      `This is not a formfolk body (it starts with "${magic}", not "FFBD"): hand in the bytes of formfolk/body.bin.`,
    )
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
  const version = view.getUint32(4, true)
  if (version !== 1)
    throw new Error(
      `This body has version ${version}, this formfolk reads version 1: take body.bin and formfolk from the same package.`,
    )
  const headerLength = view.getUint32(8, true)
  if (12 + headerLength > raw.length)
    throw new Error('The body is cut off (its header is longer than the file): load body.bin again, all of it.')
  const header = JSON.parse(new TextDecoder().decode(raw.subarray(12, 12 + headerLength)))
  const start = 12 + headerLength
  const block = <K extends Block['type']>(name: string, kind: K): InstanceType<(typeof KINDS)[K]> => {
    const b: Block | undefined = header.blocks[name]
    if (!b || b.type !== kind) throw new Error(`The body has no block "${name}" of ${kind}.`)
    const Kind = KINDS[kind]
    const end = start + b.offset + b.count * Kind.BYTES_PER_ELEMENT
    if (end > raw.length) throw new Error(`The body is cut off in "${name}": load body.bin again, all of it.`)
    // A copy, aligned: the file may sit anywhere in its buffer.
    return new Kind(raw.slice(start + b.offset, end).buffer) as InstanceType<(typeof KINDS)[K]>
  }

  const n: number = header.vertices
  const packed = block('positions', 'int16')
  const positions = new Float32Array(n * 3)
  for (let i = 0; i < n * 3; i++) positions[i] = packed[i]! * header.step + header.centre[i % 3]
  const shapeVertices = block('shapeVertices', 'uint16')
  const shapeDeltas = block('shapeDeltas', 'int16')
  const shapes = (header.shapeTable as [number, number][]).map(([from, count]) => ({
    vertices: shapeVertices.subarray(from, from + count),
    deltas: shapeDeltas.subarray(from * 3, (from + count) * 3),
  }))
  const allGroups = block('groups', 'uint8')
  const groups = new Map<string, Uint8Array>()
  ;(header.groups as string[]).forEach((name, i) => groups.set(name, allGroups.subarray(i * n, (i + 1) * n)))

  const model: ModelData = {
    id: header.id,
    step: header.step,
    vertices: n,
    parts: header.parts,
    positions,
    index: block('index', 'uint16'),
    modeNames: header.modes,
    modes: block('modes', 'int16'),
    jointModes: block('jointModes', 'float32'),
    jointNames: header.joints,
    parents: header.parents,
    joints: block('joints', 'float32'),
    axes: block('axes', 'float32'),
    skinning: header.skinning,
    skinJoints: block('skinJoints', 'uint8'),
    skinWeights: block('skinWeights', 'uint8'),
    shapeNames: header.shapes,
    shapes,
    groups,
    limbNames: header.limbs,
    limb: block('limb', 'uint8'),
    along: block('along', 'uint16'),
    around: block('around', 'uint16'),
    measures: header.measures,
    points: header.points,
    fields: header.fields,
    cache: new Map(),
  }
  if (model.modes.length !== model.modeNames.length * n * 3)
    throw new Error('The body is cut off in its modes: load body.bin again, all of it.')
  return model
}

/** The inside of a model that `readModel` gave. */
export function dataOf(model: Model): ModelData {
  if (!('modes' in model)) throw new Error('This is not a model: hand in what readModel(bytes) gave.')
  return model as ModelData
}

/** Which modes a kind has: `bone`, `body`, `face` or `eyes`. */
export function modesOf(model: ModelData, kind: string): number[] {
  const out: number[] = []
  model.modeNames.forEach((name, i) => {
    if (name.startsWith(`${kind}_`)) out.push(i)
  })
  return out
}

/** Kept with the model: worked out the first time it is asked for. */
export function once<T>(model: ModelData, key: string, make: () => T): T {
  if (!model.cache.has(key)) model.cache.set(key, make())
  return model.cache.get(key) as T
}
