/** Vertices, triangles and what moves them, for shapes that are made here and not taken from a model. */
import type { Rgb } from '../figure/colors.js'
import { add, cross, dot, scaled, sub, unit } from '../figure/math.js'
import { normalsOf } from '../figure/mesh.js'
import type { Part, Vec3 } from '../figure/types.js'
import { type ShapeName, SHAPES } from '../model/names.js'

/** What a vertex follows: skinning joints with their shares, up to four that sum to 1. */
export type Hang = readonly (readonly [bone: number, share: number])[]

export const clamp = (x: number, low = 0, high = 1): number => Math.min(high, Math.max(low, x))
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const mixed = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, scaled(sub(b, a), t))
/** 0 up to `from`, 1 after `to`, slow at both ends. */
export function smooth(x: number, from = 0, to = 1): number {
  const t = clamp((x - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/** Cosine and sine of a share of a full turn. Only sums and products, so that every engine gives the same bytes. */
export function around(share: number): [cos: number, sin: number] {
  const x = (share - Math.round(share)) * 2 * Math.PI
  let [cos, sin, term] = [0, 0, 1]
  for (let n = 0; n < 26; n++) {
    const sign = n % 4 < 2 ? 1 : -1
    if (n % 2) sin += sign * term
    else cos += sign * term
    term *= x / (n + 1)
  }
  return [cos, sin]
}

/** Weights of four joints as bytes that sum to 255. */
function bytesOf(hang: Hang): { joints: number[]; weights: number[] } {
  const shares = new Map<number, number>()
  for (const [bone, share] of hang) if (share > 0) shares.set(bone, (shares.get(bone) ?? 0) + share)
  const four = [...shares].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4)
  const sum = four.reduce((total, [, share]) => total + share, 0)
  const weights = four.map(([, share]) => Math.round((share / sum) * 255))
  weights[0]! += 255 - weights.reduce((total, weight) => total + weight, 0)
  const joints = four.map(([bone]) => bone)
  while (joints.length < 4) {
    joints.push(joints[0]!)
    weights.push(0)
  }
  return { joints, weights }
}

/** A part while it is made. */
export class Cut {
  readonly positions: number[] = []
  readonly colors: number[] = []
  readonly joints: number[] = []
  readonly weights: number[] = []
  readonly index: number[] = []
  readonly #shapes = new Map<number, { vertices: number[]; deltas: number[] }>()
  readonly #facing = new Map<number, Vec3>()

  constructor(
    readonly name: string,
    readonly material: Part['material'],
  ) {}

  point(at: Vec3, color: Rgb, hang: Hang): number {
    this.positions.push(...at)
    this.colors.push(...color.map(Math.round))
    const { joints, weights } = bytesOf(hang)
    this.joints.push(...joints)
    this.weights.push(...weights)
    return this.positions.length / 3 - 1
  }

  face(a: number, b: number, c: number): void {
    this.index.push(a, b, c)
  }

  /** Where a vertex looks whose triangles are all closed to a line at rest: a lid, the teeth behind shut lips. */
  faces(vertex: number, way: Vec3): void {
    this.#facing.set(vertex, way)
  }

  /** Where a face shape at its full amount takes a vertex. */
  moves(vertex: number, shape: ShapeName, to: Vec3): void {
    const by = [0, 1, 2].map((a) => to[a]! - this.positions[vertex * 3 + a]!)
    if (by.every((d) => Math.abs(d) < 1e-6)) return
    const at = SHAPES.indexOf(shape)
    const found = this.#shapes.get(at) ?? { vertices: [], deltas: [] }
    found.vertices.push(vertex)
    found.deltas.push(...by)
    this.#shapes.set(at, found)
  }

  /** The part, or nothing when it has no triangles. */
  part(): Part | undefined {
    if (!this.index.length) return undefined
    const positions = Float32Array.from(this.positions)
    const index = Uint32Array.from(this.index)
    const normals = normalsOf(positions, index)
    for (const [vertex, way] of this.#facing) {
      if (normals.subarray(vertex * 3, vertex * 3 + 3).every((x) => x === 0)) {
        normals.set(unit(way), vertex * 3)
      }
    }
    const shapes = [...this.#shapes]
      .sort(([a], [b]) => a - b)
      .map(([shape, { vertices, deltas }]) => ({
        shape,
        vertices: Uint16Array.from(vertices),
        deltas: Float32Array.from(deltas),
      }))
    return {
      name: this.name,
      material: this.material,
      positions,
      normals,
      colors: Uint8Array.from(this.colors),
      joints: Uint8Array.from(this.joints),
      weights: Uint8Array.from(this.weights),
      index,
      moving: shapes.reduce((most, { vertices }) => Math.max(most, ...vertices.map((v) => v + 1)), 0),
      shapes,
    }
  }
}

/** A closed outline around a place: half as wide as `u` one way and as `v` the other. */
export interface Ring {
  at: Vec3
  u: Vec3
  v: Vec3
  /** 0 an ellipse, 0.1 one with fuller corners. */
  square?: number
}

/** A place on a ring, by the share of a turn from `u` over `v`. */
export function onRing({ at, u, v, square = 0 }: Ring, share: number): Vec3 {
  const [c, s] = around(share)
  const full = 1 + 4 * square * c * c * s * s
  return add(at, add(scaled(u, c * full), scaled(v, s * full)))
}

export interface Loft {
  color: Rgb
  hang: (at: Vec3) => Hang
  segments?: number
  /** Flat lids on the first and the last ring, with a sharp edge. */
  start?: boolean
  end?: boolean
}

/** A skin over rings, one after the other. */
export function loft(cut: Cut, rings: readonly Ring[], { color, hang, segments = 20, start, end }: Loft): void {
  const first = rings[0]!
  const last = rings.at(-1)!
  // Which way round the rings go decides which side of a triangle is outside.
  const out = dot(cross(first.u, first.v), sub(last.at, first.at)) < 0
  const face = (a: number, b: number, c: number) => (out ? cut.face(a, c, b) : cut.face(a, b, c))
  const row = (ring: Ring) =>
    Array.from({ length: segments }, (_, i) => {
      const at = onRing(ring, i / segments)
      return cut.point(at, color, hang(at))
    })
  const rows = rings.map(row)
  for (let r = 0; r + 1 < rows.length; r++) {
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments
      face(rows[r]![i]!, rows[r]![j]!, rows[r + 1]![j]!)
      face(rows[r]![i]!, rows[r + 1]![j]!, rows[r + 1]![i]!)
    }
  }
  for (const [ring, wanted, back] of [
    [first, start, true],
    [last, end, false],
  ] as const) {
    if (!wanted) continue
    const middle = cut.point(ring.at, color, hang(ring.at))
    const rim = row(ring)
    for (let i = 0; i < segments; i++) {
      const [a, b] = [rim[i]!, rim[(i + 1) % segments]!]
      if (back) face(middle, b, a)
      else face(middle, a, b)
    }
  }
}

/** A ball, or an egg with three half-axes. */
export function ball(cut: Cut, at: Vec3, axes: readonly [Vec3, Vec3, Vec3], color: Rgb, hang: Hang, fine = 14): void {
  const [u, v, w] = axes
  const rows = Math.max(4, Math.round(fine / 2))
  const rings = Array.from({ length: rows + 1 }, (_, r): Ring => {
    const [c, s] = around((0.5 * clamp(r, 0.02, rows - 0.02)) / rows)
    return { at: add(at, scaled(w, c)), u: scaled(u, s), v: scaled(v, s) }
  })
  loft(cut, rings, { color, hang: () => hang, segments: fine })
}

/** Points of a flat piece in its own two directions, its triangles (seen from the front) and its rim in order. */
export interface Flat {
  points: (readonly [u: number, v: number])[]
  triangles: (readonly [number, number, number])[]
  rim: number[]
}

/** `u` from -1 to 1 with more columns at the ends, `v` from 0 (top) to 1. */
export function strip(columns: number, rows: number): Flat {
  const points: [number, number][] = []
  const triangles: [number, number, number][] = []
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= columns; c++) points.push([-around((0.5 * c) / columns)[0], r / rows])
  }
  const at = (r: number, c: number) => r * (columns + 1) + c
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      triangles.push([at(r, c), at(r + 1, c), at(r + 1, c + 1)], [at(r, c), at(r + 1, c + 1), at(r, c + 1)])
    }
  }
  const steps = (n: number) => Array.from({ length: n }, (_, i) => i)
  const rim = [
    ...steps(rows).map((r) => at(r, 0)),
    ...steps(columns).map((c) => at(rows, c)),
    ...steps(rows).map((r) => at(rows - r, columns)),
    ...steps(columns).map((c) => at(0, columns - c)),
  ]
  return { points, triangles, rim }
}

/** A round piece of radius 1. */
export function disc(segments: number, rings: number): Flat {
  const points: [number, number][] = [[0, 0]]
  const triangles: [number, number, number][] = []
  const at = (r: number, i: number) => 1 + (r - 1) * segments + (i % segments)
  for (let r = 1; r <= rings; r++) {
    for (let i = 0; i < segments; i++) {
      const [c, s] = around(i / segments)
      points.push([(c * r) / rings, (s * r) / rings])
      if (r === 1) triangles.push([0, at(1, i), at(1, i + 1)])
      else triangles.push([at(r - 1, i), at(r, i), at(r, i + 1)], [at(r - 1, i), at(r, i + 1), at(r - 1, i + 1)])
    }
  }
  return { points, triangles, rim: Array.from({ length: segments }, (_, i) => at(rings, i)) }
}

export interface Patch {
  color: Rgb
  hang: Hang | ((at: Vec3) => Hang)
  /** How far its front is over what it lies on, and how far down its sides go. */
  over: number
  down?: number
  /** The colour of its sides, if they have another. */
  side?: Rgb
  /** The face shapes that move it. */
  shapes?: readonly ShapeName[]
}

/** A flat piece laid on something: `place` says where a point of it is, how far over the ground, for a face shape. */
export function patch(
  cut: Cut,
  { points, triangles, rim }: Flat,
  place: (u: number, v: number, over: number, shape?: ShapeName) => Vec3,
  { color, hang, over, down, side = color, shapes = [] }: Patch,
): void {
  const lay = ([u, v]: Flat['points'][number], high: number, tone = color): number => {
    const at = place(u, v, high)
    const vertex = cut.point(at, tone, typeof hang === 'function' ? hang(at) : hang)
    cut.faces(vertex, sub(place(u, v, over), place(u, v, down ?? over - 0.01)))
    for (const shape of shapes) cut.moves(vertex, shape, place(u, v, high, shape))
    return vertex
  }
  const front = points.map((point) => lay(point, over))
  for (const [a, b, c] of triangles) cut.face(front[a]!, front[b]!, front[c]!)
  if (down === undefined) return
  const top = rim.map((i) => lay(points[i]!, over, side))
  const foot = rim.map((i) => lay(points[i]!, down, side))
  rim.forEach((_, i) => {
    const j = (i + 1) % rim.length
    cut.face(top[i]!, foot[i]!, foot[j]!)
    cut.face(top[i]!, foot[j]!, top[j]!)
  })
}
