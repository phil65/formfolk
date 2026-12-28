/**
 * Where a ray meets a triangle (Möller and Trumbore): the distance along the ray, or NaN if it misses. `t` is the
 * place of the triangle's first corner in `index`.
 */
export function meet(
  positions: ArrayLike<number>,
  index: ArrayLike<number>,
  t: number,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
): number {
  const a = index[t]! * 3
  const b = index[t + 1]! * 3
  const c = index[t + 2]! * 3
  const e1x = positions[b]! - positions[a]!
  const e1y = positions[b + 1]! - positions[a + 1]!
  const e1z = positions[b + 2]! - positions[a + 2]!
  const e2x = positions[c]! - positions[a]!
  const e2y = positions[c + 1]! - positions[a + 1]!
  const e2z = positions[c + 2]! - positions[a + 2]!
  const px = dy * e2z - dz * e2y
  const py = dz * e2x - dx * e2z
  const pz = dx * e2y - dy * e2x
  const det = e1x * px + e1y * py + e1z * pz
  if (Math.abs(det) < 1e-14) return Number.NaN
  const tx = ox - positions[a]!
  const ty = oy - positions[a + 1]!
  const tz = oz - positions[a + 2]!
  const u = (tx * px + ty * py + tz * pz) / det
  if (u < -1e-6 || u > 1 + 1e-6) return Number.NaN
  const qx = ty * e1z - tz * e1y
  const qy = tz * e1x - tx * e1z
  const qz = tx * e1y - ty * e1x
  const w = (dx * qx + dy * qy + dz * qz) / det
  if (w < -1e-6 || u + w > 1 + 1e-6) return Number.NaN
  const distance = (e2x * qx + e2y * qy + e2z * qz) / det
  return distance > 0 ? distance : Number.NaN
}
