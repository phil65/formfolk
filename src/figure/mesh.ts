/** Normals of a mesh, each the mean of its triangles' by their size. */
export function normalsOf(positions: Float32Array, index: ArrayLike<number>): Float32Array {
  const out = new Float32Array(positions.length)
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]! * 3
    const b = index[t + 1]! * 3
    const c = index[t + 2]! * 3
    const ux = positions[b]! - positions[a]!
    const uy = positions[b + 1]! - positions[a + 1]!
    const uz = positions[b + 2]! - positions[a + 2]!
    const vx = positions[c]! - positions[a]!
    const vy = positions[c + 1]! - positions[a + 1]!
    const vz = positions[c + 2]! - positions[a + 2]!
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    for (const v of [a, b, c]) {
      out[v]! += nx
      out[v + 1]! += ny
      out[v + 2]! += nz
    }
  }
  for (let v = 0; v < out.length; v += 3) {
    const length = Math.sqrt(out[v]! * out[v]! + out[v + 1]! * out[v + 1]! + out[v + 2]! * out[v + 2]!) || 1
    out[v]! /= length
    out[v + 1]! /= length
    out[v + 2]! /= length
  }
  return out
}
