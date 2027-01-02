import type { Quat, Vec3 } from './types.js'

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const scaled = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const length = (a: Vec3): number => Math.sqrt(dot(a, a))
export const unit = (a: Vec3): Vec3 => scaled(a, 1 / (length(a) || 1))

export const IDENTITY: Quat = [0, 0, 0, 1]

/** A turn by `degrees` about an axis. */
export function about(axis: Vec3, degrees: number): Quat {
  const long = Math.hypot(...axis)
  if (long === 0) return IDENTITY
  const half = (degrees * Math.PI) / 360
  const sine = Math.sin(half)
  return [(axis[0] / long) * sine, (axis[1] / long) * sine, (axis[2] / long) * sine, Math.cos(half)]
}

/** First `b`, then `a`. */
export function times(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ]
}

export const inverse = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]]

export function turned(q: Quat, v: Vec3): Vec3 {
  const u: Vec3 = [q[0], q[1], q[2]]
  const t = scaled(cross(u, v), 2)
  return add(add(v, scaled(t, q[3])), cross(u, t))
}

/** The shortest turn that brings direction `from` to `to`. */
export function between(from: Vec3, to: Vec3): Quat {
  const a = unit(from)
  const b = unit(to)
  const d = dot(a, b)
  if (d < -0.999999) {
    const side = unit(cross(Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], a))
    return [side[0], side[1], side[2], 0]
  }
  const [x, y, z] = cross(a, b)
  const w = 1 + d
  const n = Math.sqrt(x * x + y * y + z * z + w * w)
  return [x / n, y / n, z / n, w / n]
}

/** A quaternion as nine numbers, row by row. */
export function matrixOf(q: ArrayLike<number>, at: number, out: Float32Array | Float64Array, to: number): void {
  const x = q[at]!
  const y = q[at + 1]!
  const z = q[at + 2]!
  const w = q[at + 3]!
  out[to] = 1 - 2 * (y * y + z * z)
  out[to + 1] = 2 * (x * y - z * w)
  out[to + 2] = 2 * (x * z + y * w)
  out[to + 3] = 2 * (x * y + z * w)
  out[to + 4] = 1 - 2 * (x * x + z * z)
  out[to + 5] = 2 * (y * z - x * w)
  out[to + 6] = 2 * (x * z - y * w)
  out[to + 7] = 2 * (y * z + x * w)
  out[to + 8] = 1 - 2 * (x * x + y * y)
}

/** `out[to…] = a[ia…] · b[ib…]`, both nine numbers row by row. */
export function multiply(
  a: ArrayLike<number>,
  ia: number,
  b: ArrayLike<number>,
  ib: number,
  out: Float32Array | Float64Array,
  to: number,
): void {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[to + r * 3 + c] =
        a[ia + r * 3]! * b[ib + c]! + a[ia + r * 3 + 1]! * b[ib + 3 + c]! + a[ia + r * 3 + 2]! * b[ib + 6 + c]!
    }
  }
}
