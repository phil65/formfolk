import type { Rgb } from '../figure/colors.js'
import { normalsOf } from '../figure/mesh.js'
import type { BodyFacts, Part, Vec3 } from '../figure/types.js'
import type { Head } from './head.js'

/** Points, colours and triangles as they are collected, before they become a part. */
export interface Mesh {
  positions: number[]
  /** sRGB bytes, three a point. */
  colors: number[]
  index: number[]
}

export const emptyMesh = (): Mesh => ({ positions: [], colors: [], index: [] })

/** Adds a point; answers its number. */
export function point(mesh: Mesh, at: Vec3, color: Rgb): number {
  mesh.positions.push(at[0], at[1], at[2])
  mesh.colors.push(
    Math.round(Math.min(255, Math.max(0, color[0]))),
    Math.round(Math.min(255, Math.max(0, color[1]))),
    Math.round(Math.min(255, Math.max(0, color[2]))),
  )
  return mesh.positions.length / 3 - 1
}

/**
 * A ball of hair: a knot, a curl. Its side towards `inner` (the middle of the head) is darker, so the creases
 * between balls show without a lamp.
 */
export function ball(mesh: Mesh, centre: Vec3, radius: number, color: Rgb, inner: Vec3, rings = 5, around = 8): void {
  const first = mesh.positions.length / 3
  const away = [centre[0] - inner[0], centre[1] - inner[1], centre[2] - inner[2]]
  const far = Math.hypot(away[0]!, away[1]!, away[2]!) || 1
  for (let ring = 0; ring <= rings; ring++) {
    const polar = (Math.PI * ring) / rings
    for (let k = 0; k < around; k++) {
      const turn = (2 * Math.PI * (k + 0.5 * (ring % 2))) / around
      const n = [Math.sin(polar) * Math.cos(turn), Math.cos(polar), Math.sin(polar) * Math.sin(turn)]
      const facing = (n[0]! * away[0]! + n[1]! * away[1]! + n[2]! * away[2]!) / far
      const light = 0.6 + 0.4 * smooth((facing + 0.5) / 1.2)
      point(
        mesh,
        [centre[0] + radius * n[0]!, centre[1] + radius * n[1]!, centre[2] + radius * n[2]!],
        [color[0] * light, color[1] * light, color[2] * light],
      )
    }
  }
  for (let ring = 0; ring < rings; ring++) {
    for (let k = 0; k < around; k++) {
      const a = first + ring * around + k
      const b = first + ring * around + ((k + 1) % around)
      mesh.index.push(a, b, a + around, b, b + around, a + around)
    }
  }
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

/**
 * Hair as a part. It hangs on the head; what hangs below the jaw goes over to the neck, and below the shoulders to
 * the chest, so long hair stays on the back when the head turns. No face shape moves it.
 */
export function hairPart(facts: BodyFacts, head: Head, name: string, mesh: Mesh, roughness: number): Part {
  const positions = Float32Array.from(mesh.positions)
  const index = Uint32Array.from(mesh.index)
  const count = positions.length / 3
  const { skinning, joints } = facts.skeleton
  const entry = (joint: string) => skinning.findIndex((s) => joints[s.follows]!.name === joint && s.driver < 0)
  const [onHead, onNeck, onChest] = [entry('head'), entry('neck'), entry('spine_3')]
  const jaw = head.levels.chin + 0.02 * head.size
  const base = head.levels.neck
  const bones = new Uint8Array(count * 4)
  const weights = new Uint8Array(count * 4)
  for (let v = 0; v < count; v++) {
    const y = positions[v * 3 + 1]!
    // A neck shorter than 4 cm under the jaw still has a span to go over in.
    const below = smooth((jaw - y) / Math.max(0.01, jaw - base - 0.03))
    const chest = below * smooth((base + 0.03 - y) / 0.1)
    const shares = [1 - below, below - chest, chest].map((share) => Math.round(share * 255))
    // What rounding left over or took too much goes to the largest share, which can bear it.
    shares[shares.indexOf(Math.max(...shares))]! += 255 - shares[0]! - shares[1]! - shares[2]!
    bones.set([onHead, onNeck, onChest, 0], v * 4)
    weights.set([...shares, 0], v * 4)
  }
  return {
    name,
    material: { kind: 'hair', roughness, doubleSided: true },
    positions,
    normals: normalsOf(positions, index),
    colors: Uint8Array.from(mesh.colors),
    joints: bones,
    weights,
    index,
    moving: 0,
    shapes: [],
  }
}
