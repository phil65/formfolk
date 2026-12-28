import type { BodyFacts } from '../figure/types.js'
import { LIMBS } from '../model/names.js'
import { meet } from './ray.js'

const RAD = Math.PI / 180
const CELL = 6
const COLUMNS = 360 / CELL
/** Metres of height a row of the grid spans. */
const ROW = 0.025

/**
 * The body as hanging hair meets it: for a height and a direction around, how far the skin of head, neck and trunk
 * is from an upright line through the head. 0 where there is none.
 */
export type Wall = (az: number, y: number) => number

export function wallOf(facts: BodyFacts, x: number, z: number, lowest: number): Wall {
  const { positions, index, limb } = facts
  const mine = ['torso', 'neck', 'head'].map((name) => LIMBS.indexOf(name as 'torso'))
  let top = 0
  for (let i = 1; i < positions.length; i += 3) top = Math.max(top, positions[i]!)
  const rows = Math.ceil((top - lowest) / ROW) + 1
  const cells: number[][] = Array.from({ length: COLUMNS * rows }, () => [])
  for (let t = 0; t < index.length; t += 3) {
    const corners = [index[t]!, index[t + 1]!, index[t + 2]!]
    if (!corners.every((v) => mine.includes(limb[v]!))) continue
    const ys = corners.map((v) => positions[v * 3 + 1]!)
    if (Math.max(...ys) < lowest) continue
    let az = corners.map((v) => Math.atan2(positions[v * 3]! - x, positions[v * 3 + 2]! - z) / RAD)
    const wide = Math.max(...az) - Math.min(...az) > 180
    if (wide) az = az.map((a) => (a < 0 ? a + 360 : a))
    // A triangle that still spans half a turn lies around the line: every column asks it.
    const around = Math.max(...az) - Math.min(...az) > 150
    const from = around ? 0 : Math.floor((Math.min(...az) + 180) / CELL)
    const to = around ? COLUMNS - 1 : Math.floor((Math.max(...az) + 180) / CELL)
    const low = Math.max(0, Math.floor((Math.min(...ys) - lowest) / ROW))
    const high = Math.min(rows - 1, Math.floor((Math.max(...ys) - lowest) / ROW))
    for (let row = low; row <= high; row++) {
      for (let column = from; column <= to; column++) cells[row * COLUMNS + (column % COLUMNS)]!.push(t)
    }
  }
  return (az, y) => {
    const row = Math.floor((y - lowest) / ROW)
    if (row < 0 || row >= rows) return 0
    const column = Math.floor(((((az + 180) % 360) + 360) % 360) / CELL) % COLUMNS
    const dx = Math.sin(az * RAD)
    const dz = Math.cos(az * RAD)
    let far = 0
    for (const t of cells[row * COLUMNS + column]!) {
      const distance = meet(positions, index, t, x, y, z, dx, 0, dz)
      if (distance > far) far = distance
    }
    return far
  }
}
