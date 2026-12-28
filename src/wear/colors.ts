import { rgb } from '../figure/colors.js'
import type { Color } from '../person/types.js'

/** A colour darker by a share from 0 to 1, as `#rrggbb`. */
export function shade(color: Color, by: number): Color {
  return `#${rgb(color)
    .map((byte) =>
      Math.round(byte * (1 - by))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}
