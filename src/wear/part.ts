import { normalsOf } from '../figure/mesh.js'
import type { BodyFacts, Part } from '../figure/types.js'
import type { Sheet } from './sheet.js'

/** Shares that sum 1 as bytes that sum 255: rounded down, and what is missing given to the largest remainders. */
function bytesOf(weights: readonly number[]): number[] {
  const exact = weights.map((weight) => weight * 255)
  const bytes = exact.map(Math.floor)
  const order = exact.map((x, k) => [x - bytes[k]!, k] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  let missing = 255 - bytes.reduce((sum, byte) => sum + byte, 0)
  for (const [, k] of order) {
    if (missing-- <= 0) break
    bytes[k]! += 1
  }
  return bytes
}

const tables = new WeakMap<BodyFacts, Map<number, number>[]>()

/** For each face shape: where in its lists a skin vertex is. */
function shapeTables(facts: BodyFacts): Map<number, number>[] {
  let known = tables.get(facts)
  if (!known) {
    known = facts.shapes.map(({ vertices }) => new Map(Array.from(vertices, (vertex, i) => [vertex, i])))
    tables.set(facts, known)
  }
  return known
}

/**
 * The sheets of one garment as a part. A vertex between skin vertices that the face shapes move takes its share of
 * what they do there, and such vertices come first, as `Part.moving` asks.
 */
export function partOf(facts: BodyFacts, name: string, sheets: readonly Sheet[]): Part {
  const first = sheets[0]!
  const all = sheets.reduce((sum, sheet) => sum + sheet.positions.length / 3, 0)
  const skin: number[] = []
  const share: number[] = []
  const used = new Uint8Array(all)
  let offset = 0
  for (const sheet of sheets) {
    skin.push(...sheet.skin)
    share.push(...sheet.share)
    for (const v of sheet.index) used[offset + v] = 1
    offset += sheet.positions.length / 3
  }
  const moves = (v: number) => [0, 1, 2].some((k) => share[v * 3 + k]! > 0 && skin[v * 3 + k]! < facts.moving)
  // Only vertices that a triangle uses, those that the face moves first.
  const order = Array.from({ length: all }, (_, v) => v)
    .filter((v) => used[v])
    .sort((a, b) => Number(moves(b)) - Number(moves(a)) || a - b)
  const count = order.length
  if (count > 65535) throw new Error(`${name} has ${count} vertices, a part holds 65,535.`)
  const at = new Uint32Array(all)
  order.forEach((old, now) => (at[old] = now))
  const moving = order.findIndex((old) => !moves(old))

  const part: Part = {
    name,
    material: first.material,
    positions: new Float32Array(count * 3),
    normals: new Float32Array(0),
    colors: new Uint8Array(count * 3),
    joints: new Uint8Array(count * 4),
    weights: new Uint8Array(count * 4),
    index: new Uint32Array(sheets.reduce((sum, sheet) => sum + sheet.index.length, 0)),
    moving: moving < 0 ? count : moving,
    shapes: [],
  }
  let vertex = 0
  let corner = 0
  for (const sheet of sheets) {
    const many = sheet.positions.length / 3
    for (let v = 0; v < many; v++) {
      if (!used[vertex + v]) continue
      const now = at[vertex + v]!
      part.positions.set(sheet.positions.slice(v * 3, v * 3 + 3), now * 3)
      part.colors.set(sheet.colors.slice(v * 3, v * 3 + 3), now * 3)
      part.joints.set(sheet.joints.slice(v * 4, v * 4 + 4), now * 4)
      part.weights.set(bytesOf(sheet.weights.slice(v * 4, v * 4 + 4)), now * 4)
    }
    for (const v of sheet.index) part.index[corner++] = at[vertex + v]!
    vertex += many
  }
  part.normals = normalsOf(part.positions, part.index)
  if (!part.moving) return part

  const where = shapeTables(facts)
  facts.shapes.forEach(({ shape, deltas }, s) => {
    const vertices: number[] = []
    const moved: number[] = []
    for (let now = 0; now < part.moving; now++) {
      const old = order[now]!
      const delta = [0, 0, 0]
      let any = false
      for (let k = 0; k < 3; k++) {
        const i = share[old * 3 + k]! > 0 ? where[s]!.get(skin[old * 3 + k]!) : undefined
        if (i === undefined) continue
        any = true
        for (let a = 0; a < 3; a++) delta[a]! += share[old * 3 + k]! * deltas[i * 3 + a]!
      }
      if (!any) continue
      vertices.push(now)
      moved.push(...delta)
    }
    if (vertices.length)
      part.shapes.push({ shape, vertices: Uint16Array.from(vertices), deltas: Float32Array.from(moved) })
  })
  return part
}
