import { mix, type Rgb } from '../figure/colors.js'
import type { Head } from './head.js'
import { type Mesh, point } from './mesh.js'

/** Degrees between two columns of the cap. */
const STEP = 3
const ROWS = 14

export interface CapGiven {
  /** Metres over the skull, for a direction around and a share from the crown (0) to the hairline (1). */
  lift(az: number, down: number): number
  color(az: number, down: number, lift: number): Rgb
  /** The skin's colour: the hairline fades to it. */
  skin: Rgb
  /** How far the last row fades to the skin, 0 to 1. */
  fade: number
}

/**
 * The hair that lies on the skull, as one closed surface from the crown down to the hairline: no scalp shows
 * through it, whatever the locks above it do.
 */
export function cap(mesh: Mesh, head: Head, given: CapGiven): void {
  const columns = 360 / STEP
  const crown = point(mesh, head.at(0, 90, given.lift(0, 0)), given.color(0, 0, given.lift(0, 0)))
  const rows: number[][] = []
  for (let row = 1; row <= ROWS; row++) {
    // Rows are closer together towards the hairline, where the lift falls to nothing.
    const down = 1 - (1 - row / ROWS) ** 1.5
    rows.push(
      Array.from({ length: columns }, (_, column) => {
        const az = -180 + column * STEP
        const el = 90 - (90 - head.hairline(az)) * down
        const edge = row === ROWS ? given.fade : row === ROWS - 1 ? given.fade * 0.35 : 0
        const lift = given.lift(az, down)
        return point(mesh, head.at(az, el, lift), mix(given.color(az, down, lift), given.skin, edge))
      }),
    )
  }
  for (let column = 0; column < columns; column++) {
    const next = (column + 1) % columns
    mesh.index.push(crown, rows[0]![column]!, rows[0]![next]!)
    for (let row = 0; row < ROWS - 1; row++) {
      const [a, b] = [rows[row]![column]!, rows[row]![next]!]
      const [c, d] = [rows[row + 1]![column]!, rows[row + 1]![next]!]
      mesh.index.push(a, c, b, b, c, d)
    }
  }
}
