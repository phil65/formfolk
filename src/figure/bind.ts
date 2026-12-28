import { normalsOf } from './mesh.js'
import type { BodyFacts, Part } from './types.js'

/** The side of a cube of the grid that skin vertices are sorted into, in metres. */
const CELL = 0.03

/**
 * For points on or near the skin (a garment's, a hair's roots): which skin vertex is nearest to each. With `among`
 * only the vertices it says yes to are asked, `(v) => facts.limb[v] === LIMBS.indexOf('torso')`.
 */
export function nearestSkin(
  facts: BodyFacts,
  points: ArrayLike<number>,
  among?: (vertex: number) => boolean,
): Uint32Array {
  const { positions } = facts
  const cells = new Map<string, number[]>()
  const key = (x: number, y: number, z: number) =>
    `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`
  for (let v = 0; v < positions.length / 3; v++) {
    if (among && !among(v)) continue
    const name = key(positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!)
    const cell = cells.get(name)
    if (cell) cell.push(v)
    else cells.set(name, [v])
  }
  if (!cells.size) throw new Error('nearestSkin: `among` left no skin vertex to choose from.')
  const out = new Uint32Array(points.length / 3)
  for (let p = 0; p < out.length; p++) {
    const [x, y, z] = [points[p * 3]!, points[p * 3 + 1]!, points[p * 3 + 2]!]
    let best = -1
    let least = Infinity
    // Rings of cubes around the point, wider until one further could not hold a nearer vertex.
    for (let ring = 0; best < 0 || (ring - 1) * CELL < Math.sqrt(least); ring++) {
      for (let i = -ring; i <= ring; i++) {
        for (let j = -ring; j <= ring; j++) {
          for (let k = -ring; k <= ring; k++) {
            if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== ring) continue
            for (const v of cells.get(key(x + i * CELL, y + j * CELL, z + k * CELL)) ?? []) {
              const d =
                (positions[v * 3]! - x) ** 2 + (positions[v * 3 + 1]! - y) ** 2 + (positions[v * 3 + 2]! - z) ** 2
              if (d < least) {
                least = d
                best = v
              }
            }
          }
        }
      }
      if (ring > 200) throw new Error(`nearestSkin: point ${p} is not a place near a body (${x}, ${y}, ${z}).`)
    }
    out[p] = best
  }
  return out
}

/** What a maker says of a part; the rest follows. */
export interface PartGiven {
  name: string
  material: Part['material']
  positions: Float32Array
  index: Uint32Array
  /** One colour for all of it as `[r, g, b]` in sRGB bytes, or three bytes a vertex. */
  color: readonly [number, number, number] | Uint8Array
  /** The skin vertex each of its vertices moves with; left out: the nearest. */
  follows?: Uint32Array
}

/**
 * A part that moves with the skin: every vertex takes the joints and weights of a skin vertex, and what the face
 * shapes do to that vertex (so a beard follows the jaw). Normals are worked out from the triangles.
 */
export function partOn(facts: BodyFacts, given: PartGiven): Part {
  const count = given.positions.length / 3
  const follows = given.follows ?? nearestSkin(facts, given.positions)
  const joints = new Uint8Array(count * 4)
  const weights = new Uint8Array(count * 4)
  for (let v = 0; v < count; v++) {
    const from = follows[v]! * 4
    joints.set(facts.joints.subarray(from, from + 4), v * 4)
    weights.set(facts.weights.subarray(from, from + 4), v * 4)
  }
  // Vertices that hang on a moving skin vertex come first, as `moving` asks.
  const order = Array.from({ length: count }, (_, v) => v).sort(
    (a, b) => Number(follows[b]! < facts.moving) - Number(follows[a]! < facts.moving) || a - b,
  )
  const at = new Uint32Array(count)
  order.forEach((old, now) => (at[old] = now))
  const sorted = <T extends Float32Array | Uint8Array>(array: T, width: number): T => {
    const out = array.slice() as T
    order.forEach((old, now) => out.set(array.subarray(old * width, (old + 1) * width), now * width))
    return out
  }
  const mine = new Map<number, number[]>()
  order.forEach((old, now) => {
    const skin = follows[old]!
    if (skin >= facts.moving) return
    const list = mine.get(skin)
    if (list) list.push(now)
    else mine.set(skin, [now])
  })
  const shapes: Part['shapes'] = []
  for (const { shape, vertices, deltas } of facts.shapes) {
    const moved: number[] = []
    const by: number[] = []
    vertices.forEach((skin, i) => {
      for (const v of mine.get(skin) ?? []) {
        moved.push(v)
        by.push(deltas[i * 3]!, deltas[i * 3 + 1]!, deltas[i * 3 + 2]!)
      }
    })
    if (moved.length) shapes.push({ shape, vertices: Uint16Array.from(moved), deltas: Float32Array.from(by) })
  }
  const positions = sorted(given.positions, 3)
  const index = Uint32Array.from(given.index, (v) => at[v]!)
  const colors =
    given.color instanceof Uint8Array
      ? sorted(given.color, 3)
      : Uint8Array.from({ length: count * 3 }, (_, i) => (given.color as readonly number[])[i % 3]!)
  return {
    name: given.name,
    material: given.material,
    positions,
    normals: normalsOf(positions, index),
    colors,
    joints: sorted(joints, 4),
    weights: sorted(weights, 4),
    index,
    moving: [...mine.values()].reduce((n, list) => n + list.length, 0),
    shapes,
  }
}
