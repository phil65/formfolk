import type { BodyFacts, Part } from '../figure/types.js'
import { meet } from './ray.js'

const RAD = Math.PI / 180
const CELL = 6
const COLUMNS = 360 / CELL
/** Metres of height a row of the grid spans. */
const ROW = 0.012
/** Metres that a triangle may reach below the lowest row: longer than any edge. */
const EDGE = 0.3

/**
 * The body as hanging hair meets it: for a height and a direction around, how far head, neck and trunk are from an
 * upright line through the head, with what they wear. 0 where there is nothing.
 */
export type Wall = (az: number, y: number) => number

/** What the wall is made of: the skin, or a garment. */
type Surface = Pick<Part, 'positions' | 'index' | 'joints' | 'weights'>

/**
 * For each vertex 1 if it is no wall: below `lowest`, or going with an arm (hair falls behind arms, not over them).
 * A triangle counts if one corner does: without those at the border there would be a hole behind each shoulder.
 */
function outside(facts: BodyFacts, { positions, joints, weights }: Surface, lowest: number): Uint8Array {
  const { skinning, joints: all } = facts.skeleton
  const arm = skinning.map(({ follows }) => /_(arm|elbow|hand)/.test(all[follows]!.name))
  const out = new Uint8Array(positions.length / 3)
  for (let v = 0; v < out.length; v++) {
    let sum = 0
    for (let k = v * 4; k < v * 4 + 4; k++) if (arm[joints[k]!]) sum += weights[k]!
    if (sum > 150 || positions[v * 3 + 1]! < lowest) out[v] = 1
  }
  return out
}

export function wallOf(facts: BodyFacts, worn: readonly Part[], x: number, z: number, lowest: number): Wall {
  let top = 0
  for (let i = 1; i < facts.positions.length; i += 3) top = Math.max(top, facts.positions[i]!)
  const rows = Math.ceil((top - lowest) / ROW) + 1
  const surfaces: Surface[] = [facts, ...worn]
  const cells = surfaces.map((surface) => {
    const { positions, index } = surface
    const out = outside(facts, surface, lowest)
    const turn = new Float64Array(out.length)
    for (let v = 0; v < turn.length; v++) {
      if (positions[v * 3 + 1]! > lowest - EDGE)
        turn[v] = Math.atan2(positions[v * 3]! - x, positions[v * 3 + 2]! - z) / RAD
    }
    const mine: number[][] = Array.from({ length: COLUMNS * rows }, () => [])
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!]
      if (out[a] && out[b] && out[c]) continue
      let [first, second, third] = [turn[a]!, turn[b]!, turn[c]!]
      if (Math.max(first, second, third) - Math.min(first, second, third) > 180) {
        if (first < 0) first += 360
        if (second < 0) second += 360
        if (third < 0) third += 360
      }
      const least = Math.min(first, second, third)
      const most = Math.max(first, second, third)
      // A triangle that still spans half a turn lies around the line: every column asks it.
      const around = most - least > 150
      const from = around ? 0 : Math.floor((least + 180) / CELL)
      const to = around ? COLUMNS - 1 : Math.floor((most + 180) / CELL)
      const [ya, yb, yc] = [positions[a * 3 + 1]!, positions[b * 3 + 1]!, positions[c * 3 + 1]!]
      const low = Math.max(0, Math.floor((Math.min(ya, yb, yc) - lowest) / ROW))
      const high = Math.min(rows - 1, Math.floor((Math.max(ya, yb, yc) - lowest) / ROW))
      for (let row = low; row <= high; row++) {
        for (let column = from; column <= to; column++) mine[row * COLUMNS + (column % COLUMNS)]!.push(t)
      }
    }
    return mine
  })
  return (az, y) => {
    const row = Math.floor((y - lowest) / ROW)
    if (row < 0 || row >= rows) return 0
    const column = Math.floor(((((az + 180) % 360) + 360) % 360) / CELL) % COLUMNS
    const dx = Math.sin(az * RAD)
    const dz = Math.cos(az * RAD)
    let far = 0
    for (let i = 0; i < surfaces.length; i++) {
      const { positions, index } = surfaces[i]!
      for (const t of cells[i]![row * COLUMNS + column]!) {
        // Most triangles of a cell lie over or under the line.
        const a = positions[index[t]! * 3 + 1]!
        const b = positions[index[t + 1]! * 3 + 1]!
        const c = positions[index[t + 2]! * 3 + 1]!
        if ((a > y && b > y && c > y) || (a < y && b < y && c < y)) continue
        const distance = meet(positions, index, t, x, y, z, dx, 0, dz)
        if (distance > far) far = distance
      }
    }
    return far
  }
}
