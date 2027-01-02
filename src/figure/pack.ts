/**
 * A figure as bytes and back: what a server builds once and a stage draws. Nothing is compressed in here, so reading
 * needs no more than typed arrays: `unpackFigure` is one synchronous call. `gzip` and `gunzip` are for the way between.
 *
 * The file: 4 bytes magic (`FFIG` a figure, `FFSH` face shapes), a version, the length of a JSON header, the header,
 * then the blocks in the order the header names them, each filled up to four bytes. Little-endian.
 */
import { SHAPES } from '../model/names.js'
import type { Drape, Figure, MaterialKind, Part, Skeleton } from './types.js'

const VERSION = 1
/** Positions are whole steps from here: a person stands on y = 0, so its middle is about a metre up. */
const CENTRE = [0, 1, 0] as const
/** Positions in steps of 0.05 mm, what a face shape moves in steps of 0.01 mm; twice that until all of a part fits. */
const POSITION_STEP = 0.00005
const DELTA_STEP = 0.00001
/** What a part can be made of. */
export const MATERIAL_KINDS: readonly MaterialKind[] = ['skin', 'eye', 'tooth', 'cloth', 'hair', 'leather']

export interface PackOptions {
  /** `false` leaves the face shapes out: for somebody whose face never moves. About a third fewer bytes. */
  face?: boolean
  /**
   * What `packShapes` gave. Face shapes that are in there are left out of the figure, and `unpackFigure` wants the
   * same bytes again: many people, their shapes once.
   */
  shapes?: Uint8Array
}

type Table = [shape: number, vertices: number][]

interface PartHeader {
  name: string
  material: Part['material']
  vertices: number
  indices: number
  moving: number
  /** Metres of one step of its positions. */
  step: number
  /** Its face shapes: here, or in the shapes that were packed apart. */
  shapes?: { step: number; table: Table } | { apart: string }
}

interface FigureHeader {
  name?: string
  model: string
  manner: Figure['manner']
  measures: Record<string, number>
  joints: { names: string[]; parents: number[] }
  skinning: { follows: number[]; driver: number[] }
  /** The joints of free cloth: which skinning joint, and how it turns. */
  drapes?: [joint: number, drape: Drape][]
  parts: PartHeader[]
}

interface ShapesHeader {
  model: string
  parts: { name: string; step: number; table: Table; hash: string }[]
}

/** A part's face shapes as they are written. */
interface PackedShapes {
  step: number
  table: Table
  vertices: Uint16Array
  deltas: Int16Array
}

type Block = Uint8Array | Int8Array | Uint16Array | Int16Array | Uint32Array | Float64Array
type BlockKind =
  | Uint8ArrayConstructor
  | Int8ArrayConstructor
  | Uint16ArrayConstructor
  | Int16ArrayConstructor
  | Uint32ArrayConstructor
  | Float64ArrayConstructor

const four = (length: number): number => (length + 3) & ~3

function written(magic: string, header: unknown, blocks: readonly Block[]): Uint8Array {
  const text = new TextEncoder().encode(JSON.stringify(header))
  const start = 12 + four(text.length)
  const out = new Uint8Array(blocks.reduce((sum, block) => sum + four(block.byteLength), start))
  // Spaces after the header: still JSON.
  out.fill(0x20, 12, start)
  for (let i = 0; i < 4; i++) out[i] = magic.charCodeAt(i)
  const view = new DataView(out.buffer)
  view.setUint32(4, VERSION, true)
  view.setUint32(8, four(text.length), true)
  out.set(text, 12)
  let at = start
  for (const block of blocks) {
    out.set(new Uint8Array(block.buffer, block.byteOffset, block.byteLength), at)
    at += four(block.byteLength)
  }
  return out
}

const MAGICS: Record<string, string> = {
  FFIG: 'a packed figure',
  FFSH: 'packed face shapes',
  FFBD: 'the body all people grow from (body.bin)',
}

interface Opened<H> {
  header: H
  /** The next block, as a copy of its own. */
  take<K extends BlockKind>(kind: K, count: number, what: string): InstanceType<K>
  /** Throws if bytes are left over. */
  done(): void
}

function opened<H>(bytes: Uint8Array, magic: 'FFIG' | 'FFSH', instead: string): Opened<H> {
  const what = MAGICS[magic]!
  if (!(bytes instanceof Uint8Array)) throw new Error(`This is not ${what}: hand in its bytes as a Uint8Array.`)
  if (bytes[0] === 0x1f && bytes[1] === 0x8b)
    throw new Error(`These bytes are gzipped: unzip them first (await gunzip(bytes)), then hand in what that gives.`)
  const found = bytes.length >= 4 ? String.fromCharCode(...bytes.subarray(0, 4)) : ''
  if (found !== magic) {
    const is = MAGICS[found] ? `it is ${MAGICS[found]}` : `it starts with "${found}", not "${magic}"`
    throw new Error(`This is not ${what} (${is}): ${instead}`)
  }
  if (bytes.length < 12) throw new Error(`This is ${what} cut off after ${bytes.length} bytes: load all of it again.`)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const version = view.getUint32(4, true)
  if (version !== VERSION)
    throw new Error(
      `This was packed as version ${version}, this formfolk reads version ${VERSION}: pack and unpack with the same formfolk.`,
    )
  const headerLength = view.getUint32(8, true)
  if (12 + headerLength > bytes.length) throw new Error(`This is ${what} cut off in its header: load all of it again.`)
  let header: H
  try {
    header = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + headerLength)))
  } catch {
    throw new Error(`The header of this is not readable, so it is not ${what} that formfolk wrote: pack it again.`)
  }
  let at = 12 + headerLength
  return {
    header,
    take(kind, count, name) {
      const length = count * kind.BYTES_PER_ELEMENT
      const padded = four(length)
      if (!Number.isInteger(count) || count < 0 || at + padded > bytes.length)
        throw new Error(`This is ${what} cut off in ${name}: load all of it again.`)
      const copy = bytes.slice(at, at + length)
      at += padded
      return new kind(copy.buffer, 0, count) as InstanceType<typeof kind>
    },
    done() {
      if (at !== bytes.length)
        throw new Error(`This is ${what} with ${bytes.length - at} bytes too many: it was changed after packing.`)
    },
  }
}

/** Numbers as whole steps from a centre, with the smallest step, a doubling of `finest`, that fits 16 bits. */
function stepped(values: Float32Array, centre: readonly number[], finest: number): { step: number; ints: Int16Array } {
  let far = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!
    if (!Number.isFinite(v)) throw new Error('A figure with NaN or Infinity cannot be packed.')
    far = Math.max(far, Math.abs(v - centre[i % centre.length]!))
  }
  let step = finest
  while (Math.round(far / step) > 32767) step *= 2
  const ints = new Int16Array(values.length)
  for (let i = 0; i < values.length; i++) ints[i] = Math.round((values[i]! - centre[i % centre.length]!) / step)
  return { step, ints }
}

function unstepped(ints: Int16Array, centre: readonly number[], step: number): Float32Array {
  const out = new Float32Array(ints.length)
  for (let i = 0; i < ints.length; i++) out[i] = ints[i]! * step + centre[i % centre.length]!
  return out
}

function packedShapes(part: Part): PackedShapes | undefined {
  if (!part.shapes.length) return undefined
  const total = part.shapes.reduce((sum, shape) => sum + shape.vertices.length, 0)
  const vertices = new Uint16Array(total)
  const all = new Float32Array(total * 3)
  let at = 0
  for (const shape of part.shapes) {
    vertices.set(shape.vertices, at)
    all.set(shape.deltas, at * 3)
    at += shape.vertices.length
  }
  const { step, ints } = stepped(all, [0], DELTA_STEP)
  return { step, table: part.shapes.map(({ shape, vertices: moved }) => [shape, moved.length]), vertices, deltas: ints }
}

function shapesOf(packed: PackedShapes, vertices: number, what: string): Part['shapes'] {
  if (!(Number.isFinite(packed.step) && packed.step > 0))
    throw new Error(`${what} has no step for its face shapes: it was changed after packing.`)
  let at = 0
  return packed.table.map(([shape, count]) => {
    if (!Number.isInteger(shape) || shape < 0 || shape >= SHAPES.length)
      throw new Error(`${what} has a face shape ${shape}, there are ${SHAPES.length}: it was changed after packing.`)
    if (!Number.isInteger(count) || count < 0 || at + count > packed.vertices.length)
      throw new Error(`${what} has invalid face shape counts: it was changed after packing.`)
    const moved = packed.vertices.subarray(at, at + count)
    for (const v of moved)
      if (v >= vertices)
        throw new Error(`${what} has a face shape for a vertex it has not: it was changed after packing.`)
    const deltas = unstepped(packed.deltas.subarray(at * 3, (at + count) * 3), [0], packed.step)
    at += count
    return { shape, vertices: moved, deltas }
  })
}

function sum(table: Table, what: string): number {
  if (!Array.isArray(table)) throw new Error(`${what} has an invalid face shape table: it was changed after packing.`)
  let total = 0
  for (const entry of table) {
    if (!Array.isArray(entry) || entry.length !== 2 || !Number.isInteger(entry[1]) || entry[1] < 0)
      throw new Error(`${what} has an invalid face shape count: it was changed after packing.`)
    total += entry[1]
  }
  return total
}

/** 16 hex digits that change with any byte: enough to tell one set of shapes from another, not a secret. */
function hashOf(shapes: PackedShapes): string {
  let a = 0x811c9dc5
  let b = 0x9e3779b9
  const mix = (byte: number): void => {
    a = Math.imul(a ^ byte, 0x01000193)
    b = Math.imul(b ^ byte, 0x85ebca6b) ^ (b >>> 13)
  }
  const text = JSON.stringify([shapes.step, shapes.table])
  for (let i = 0; i < text.length; i++) mix(text.charCodeAt(i))
  for (const block of [shapes.vertices, shapes.deltas])
    for (const byte of new Uint8Array(block.buffer, block.byteOffset, block.byteLength)) mix(byte)
  return [a, b].map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('')
}

const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

function readShapes(bytes: Uint8Array): (PackedShapes & { name: string; hash: string })[] {
  const file = opened<ShapesHeader>(
    bytes,
    'FFSH',
    'hand in what packShapes(figure) gave, the same bytes the figure was packed with.',
  )
  const parts = file.header.parts.map((part) => {
    const what = `The face shapes of "${part.name}"`
    if (!(Number.isFinite(part.step) && part.step > 0))
      throw new Error(`${what} have no step: they were changed after packing.`)
    const count = sum(part.table, what)
    return {
      ...part,
      vertices: file.take(Uint16Array, count, `the shapes of "${part.name}"`),
      deltas: file.take(Int16Array, count * 3, `the shapes of "${part.name}"`),
    }
  })
  file.done()
  return parts
}

/**
 * The face shapes of a figure, to deliver once for many people: `packFigure(other, { shapes })` leaves out what is in
 * here, `unpackFigure(bytes, shapes)` puts it back. People share the shapes of skin, teeth and tongue as long as their
 * `style` leaves the head and the eyes as they are; brows and lashes are everybody's own. Only figures with the same
 * `model` can share: take a natural figure here. A puppet's face is its own and small; packed with `shapes` or without,
 * it is the same bytes, and `unpackFigure` needs no shapes for it.
 */
export function packShapes(figure: Figure): Uint8Array {
  const parts: ShapesHeader['parts'] = []
  const blocks: Block[] = []
  for (const part of figure.parts) {
    const shapes = packedShapes(part)
    if (!shapes || parts.some(({ name }) => name === part.name)) continue
    parts.push({ name: part.name, step: shapes.step, table: shapes.table, hash: hashOf(shapes) })
    blocks.push(shapes.vertices, shapes.deltas)
  }
  return written('FFSH', { model: figure.model, parts } satisfies ShapesHeader, blocks)
}

/**
 * A figure as bytes: the same figure gives the same bytes in every engine. Positions are rounded to 0.05 mm, normals to
 * half a degree, what a face shape moves to 0.01 mm; joints, measures, colours, weights and triangles stay as they are.
 */
export function packFigure(figure: Figure, options: PackOptions = {}): Uint8Array {
  const apart = options.shapes ? readShapes(options.shapes) : []
  const { joints, skinning } = figure.skeleton
  const bones = new Float64Array(joints.length * 6 + skinning.length)
  joints.forEach((joint, j) => {
    bones.set(joint.rest, j * 6)
    bones.set(joint.axis, j * 6 + 3)
  })
  skinning.forEach(({ fraction }, s) => (bones[joints.length * 6 + s] = fraction))
  const blocks: Block[] = [bones]
  const parts = figure.parts.map((part): PartHeader => {
    const count = part.positions.length / 3
    const { step, ints } = stepped(part.positions, CENTRE, POSITION_STEP)
    const normals = Int8Array.from(part.normals, (n) => Math.round(Math.max(-1, Math.min(1, n)) * 127))
    if (part.index.some((vertex) => vertex >= count))
      throw new Error(
        `The part "${part.name}" has a triangle with a vertex it has not (${count} vertices): this is no whole figure.`,
      )
    const index = count > 65535 ? part.index : Uint16Array.from(part.index)
    blocks.push(ints, normals, part.colors, part.joints, part.weights, index)
    const header: PartHeader = {
      name: part.name,
      material: {
        kind: part.material.kind,
        roughness: part.material.roughness,
        ...(part.material.doubleSided !== undefined && { doubleSided: part.material.doubleSided }),
      },
      vertices: count,
      indices: part.index.length,
      moving: options.face === false ? 0 : part.moving,
      step,
    }
    const shapes = options.face === false ? undefined : packedShapes(part)
    if (!shapes) return header
    const shared = apart.find(
      (other) =>
        other.name === part.name &&
        other.step === shapes.step &&
        same(other.table.flat(), shapes.table.flat()) &&
        same(other.vertices, shapes.vertices) &&
        same(other.deltas, shapes.deltas),
    )
    if (shared) return { ...header, shapes: { apart: shared.hash } }
    blocks.push(shapes.vertices, shapes.deltas)
    return { ...header, shapes: { step: shapes.step, table: shapes.table } }
  })
  const drapes = skinning.flatMap(({ drape }, s): [number, Drape][] => (drape ? [[s, drape]] : []))
  const header: FigureHeader = {
    ...(figure.name !== undefined && { name: figure.name }),
    model: figure.model,
    manner: figure.manner,
    measures: Object.fromEntries(Object.entries(figure.measures).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
    joints: { names: joints.map(({ name }) => name), parents: joints.map(({ parent }) => parent) },
    skinning: { follows: skinning.map(({ follows }) => follows), driver: skinning.map(({ driver }) => driver) },
    ...(drapes.length > 0 && { drapes }),
    parts,
  }
  return written('FFIG', header, blocks)
}

function skeletonOf(header: FigureHeader, bones: Float64Array): Skeleton {
  const { names, parents } = header.joints
  const { follows, driver } = header.skinning
  if (!Array.isArray(names) || !Array.isArray(parents) || names.length !== parents.length)
    throw new Error('This figure has mismatched joint lists: it was changed after packing.')
  if (!Array.isArray(follows) || !Array.isArray(driver) || follows.length !== driver.length)
    throw new Error('This figure has mismatched skinning lists: it was changed after packing.')
  parents.forEach((parent, j) => {
    if (!Number.isInteger(parent) || !(parent >= -1 && parent < j))
      throw new Error(`Joint "${names[j]}" of this figure hangs on a joint after it: it was changed after packing.`)
  })
  follows.forEach((joint, s) => {
    const drv = driver[s]!
    if (
      !Number.isInteger(joint) ||
      !Number.isInteger(drv) ||
      !(joint >= 0 && joint < names.length && drv >= -1 && drv < names.length)
    )
      throw new Error('This figure moves vertices with a joint it has not: it was changed after packing.')
  })
  const drapes = new Map(header.drapes ?? [])
  for (const [s, { on, lines }] of drapes) {
    const known = (j: number) => Number.isInteger(j) && j >= 0 && j < names.length
    if (!Number.isInteger(s) || !Number.isInteger(on) || !(s >= 0 && s < follows.length && on >= -1 && on < s))
      throw new Error('This figure hangs cloth on a joint it has not: it was changed after packing.')
    if (!Array.isArray(lines) || !lines.every(({ from, to, by }) => known(from) && known(to) && known(by)))
      throw new Error('This figure lays cloth over a joint it has not: it was changed after packing.')
    const long = (from: number, to: number) => [0, 1, 2].some((axis) => bones[from * 6 + axis] !== bones[to * 6 + axis])
    if (!lines.length || !lines.every(({ from, to, less }) => Number.isFinite(less) && long(from, to)))
      throw new Error('This figure has cloth that no line of some length pushes: it was changed after packing.')
  }
  return {
    joints: names.map((name, j) => ({
      name: name as Skeleton['joints'][number]['name'],
      parent: parents[j]!,
      rest: [bones[j * 6]!, bones[j * 6 + 1]!, bones[j * 6 + 2]!],
      axis: [bones[j * 6 + 3]!, bones[j * 6 + 4]!, bones[j * 6 + 5]!],
    })),
    skinning: follows.map((joint, s) => {
      const drape = drapes.get(s)
      return { follows: joint, driver: driver[s]!, fraction: bones[names.length * 6 + s]!, ...(drape && { drape }) }
    }),
  }
}

/**
 * The figure that `packFigure` wrote, to draw and to act with as the one it was made from. `shapes`: the bytes of
 * `packShapes`, if the figure was packed with them.
 */
export function unpackFigure(bytes: Uint8Array, shapes?: Uint8Array): Figure {
  const file = opened<FigureHeader>(
    bytes,
    'FFIG',
    "hand in what packFigure(figure) gave. A person's text becomes a figure with buildFigure(person, model).",
  )
  const { header } = file
  const bones = file.take(Float64Array, header.joints.names.length * 6 + header.skinning.follows.length, 'its joints')
  const skeleton = skeletonOf(header, bones)
  let apart: ReturnType<typeof readShapes> | undefined
  const parts = header.parts.map((part): Part => {
    const what = `The part "${part.name}" of this figure`
    const n = part.vertices
    const inside = `"${part.name}"`
    if (!(Number.isFinite(part.step) && part.step > 0))
      throw new Error(`${what} has no step for its places: it was changed after packing.`)
    const positions = unstepped(file.take(Int16Array, n * 3, inside), CENTRE, part.step)
    const normals = Float32Array.from(file.take(Int8Array, n * 3, inside), (byte) => byte / 127)
    const colors = file.take(Uint8Array, n * 3, inside)
    const joints = file.take(Uint8Array, n * 4, inside)
    const weights = file.take(Uint8Array, n * 4, inside)
    const index = Uint32Array.from(file.take(n > 65535 ? Uint32Array : Uint16Array, part.indices, inside))
    for (const v of index)
      if (v >= n) throw new Error(`${what} has a triangle with a vertex it has not: it was changed after packing.`)
    for (const s of joints)
      if (s >= skeleton.skinning.length)
        throw new Error(`${what} follows a joint the figure has not: it was changed after packing.`)
    if (!MATERIAL_KINDS.includes(part.material.kind))
      throw new Error(
        `${what} is of "${part.material.kind}", this formfolk knows ${MATERIAL_KINDS.join(', ')}: unpack with the formfolk that packed it.`,
      )
    let own: Part['shapes'] = []
    if (part.shapes && 'apart' in part.shapes) {
      const hash = part.shapes.apart
      if (!shapes)
        throw new Error(
          'The face shapes of this figure were packed apart (packFigure got shapes): hand the same bytes in, unpackFigure(bytes, shapes).',
        )
      apart ??= readShapes(shapes)
      const found = apart.find((other) => other.hash === hash)
      if (!found)
        throw new Error(
          `These are not the shapes this figure was packed with (${inside} is missing in them): hand in the bytes packFigure got as shapes.`,
        )
      own = shapesOf(found, n, what)
    } else if (part.shapes) {
      const count = sum(part.shapes.table, what)
      own = shapesOf(
        {
          ...part.shapes,
          vertices: file.take(Uint16Array, count, `the face shapes of ${inside}`),
          deltas: file.take(Int16Array, count * 3, `the face shapes of ${inside}`),
        },
        n,
        what,
      )
    }
    return {
      name: part.name,
      material: part.material,
      positions,
      normals,
      colors,
      joints,
      weights,
      index,
      moving: part.moving,
      shapes: own,
    }
  })
  file.done()
  return {
    ...(header.name !== undefined && { name: header.name }),
    model: header.model,
    measures: header.measures as Figure['measures'],
    manner: header.manner,
    skeleton,
    parts,
  }
}

async function through(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(piped).arrayBuffer())
}

/** Bytes gzipped for the way or for a cache: about half of a packed figure. Which bytes come out is the engine's. */
export function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  return through(bytes, new CompressionStream('gzip'))
}

/** What `gzip` took in; bytes that are not gzipped come back as they are. */
export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  return bytes[0] === 0x1f && bytes[1] === 0x8b ? through(bytes, new DecompressionStream('gzip')) : bytes
}
