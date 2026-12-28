import type { Combo, ModelData } from './read.js'

/** A point for the solver: where it is on the average person, and what one deviation of each of some modes adds. */
export interface Point {
  base: [number, number, number]
  /** `basis[mode * 3 + axis]`, in metres. */
  basis: Float64Array
}

/** A mix of vertices or joints as a point that moves with the given modes. */
export function pointOf(model: ModelData, combo: Combo, modes: readonly number[]): Point {
  const base: [number, number, number] = [0, 0, 0]
  const basis = new Float64Array(modes.length * 3)
  const n = model.vertices
  for (const [kind, index, weight] of combo) {
    const rest = kind === 'vertex' ? model.positions : model.joints
    for (let a = 0; a < 3; a++) base[a]! += weight * rest[index * 3 + a]!
    modes.forEach((mode, k) => {
      for (let a = 0; a < 3; a++) {
        const moved =
          kind === 'vertex'
            ? model.modes[(mode * n + index) * 3 + a]! * model.step
            : model.jointModes[(mode * model.jointNames.length + index) * 3 + a]!
        basis[k * 3 + a]! += weight * moved
      }
    })
  }
  return { base, basis }
}

/** Where the points are for these amounts of the modes: x, y, z of each. */
export function placed(points: readonly Point[], amounts: ArrayLike<number>): Float64Array {
  const out = new Float64Array(points.length * 3)
  points.forEach(({ base, basis }, i) => {
    let x = base[0]
    let y = base[1]
    let z = base[2]
    for (let k = 0; k < amounts.length; k++) {
      const amount = amounts[k]!
      if (amount === 0) continue
      x += amount * basis[k * 3]!
      y += amount * basis[k * 3 + 1]!
      z += amount * basis[k * 3 + 2]!
    }
    out[i * 3] = x
    out[i * 3 + 1] = y
    out[i * 3 + 2] = z
  })
  return out
}
