import type { Rgb } from '../figure/colors.js'
import { nearestSkin } from '../figure/bind.js'
import { normalsOf } from '../figure/mesh.js'
import type { BodyFacts, Part, Vec3 } from '../figure/types.js'
import { LIMBS } from '../model/names.js'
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
 * How hair follows the body: `add` puts how much a point goes with each skinning joint into `shares`, and `bones` are
 * all the joints it may name.
 */
interface Follow {
  bones: readonly number[]
  add(vertex: number, shares: Float64Array): void
}

/** The hair that hangs on the head and goes over to the neck, and below the shoulders to the chest, by height alone. */
function byHeight(facts: BodyFacts, head: Head, positions: Float32Array): Follow {
  const { neck, chest, head: skull } = bonesOf(facts)
  const jaw = head.levels.chin + 0.02 * head.size
  const base = head.levels.neck
  return {
    bones: [skull, neck, chest],
    add(v, shares) {
      const y = positions[v * 3 + 1]!
      // A neck shorter than 4 cm under the jaw still has a span to go over in.
      const below = smooth((jaw - y) / Math.max(0.01, jaw - base - 0.03))
      const low = below * smooth((base + 0.03 - y) / 0.1)
      shares[skull]! += 1 - below
      shares[neck]! += below - low
      shares[chest]! += low
    },
  }
}

/** The skinning joints that hair follows: of the head and the neck, and for every joint the one of the trunk. */
function bonesOf(facts: BodyFacts) {
  const { skinning, joints } = facts.skeleton
  const plain = (joint: string) => skinning.findIndex((s) => joints[s.follows]!.name === joint && s.driver < 0)
  /** An arm's skin and a leg's move far: hair beside them stays with the shoulder and the hips. */
  const trunk = skinning.map(({ follows }, d) => {
    const [, side, limb] = /^(left|right)_(arm|leg)/.exec(joints[follows]!.name) ?? []
    return limb === 'arm' ? plain(`${side}_shoulder`) : limb === 'leg' ? plain('hips') : d
  })
  return { head: plain('head'), neck: plain('neck'), chest: plain('spine_3'), trunk }
}

const RAD = Math.PI / 180
/** Metres over the skull within which hair lies on it, and over which more it comes to hang free of it. */
const ON_SKULL = 0.012
const OFF_SKULL = 0.05
/** Degrees around and metres of height between the places at which the trunk is asked how it moves. */
const TURN = 10
const COLUMNS = 360 / TURN
const DROP = 0.025

/**
 * Long hair rests on the shoulders and the back and moves with the skin it lies on: with the shares of the trunk's skin
 * at places on a grid of heights and directions, mixed between them, so locks beside each other stay beside each other.
 * From there up to the ears it goes over to the neck and the head, so a turned head winds it and does not draw it
 * through a shoulder. What lies on the skull stays with it: above the jaw hair goes over only as far as it hangs off
 * the head.
 */
function byRest(facts: BodyFacts, head: Head, positions: Float32Array): Follow {
  const bones = bonesOf(facts)
  const { centre, levels, size } = head
  const count = positions.length / 3
  const from = levels.earTop
  const rests = levels.neck + 0.05
  const jaw = levels.chin + 0.02 * size
  // The grid ends at the shoulders and at the hips: above and below it is as there.
  const top = levels.neck + 0.03
  const rows = Math.ceil((top - facts.skeleton.joints.find(({ name }) => name === 'hips')!.rest[1]) / DROP) + 1
  const neck = new Float64Array(count)
  const trunk = new Float64Array(count)
  /** For each vertex its place on the grid, as columns and rows. */
  const column = new Float64Array(count)
  const row = new Float64Array(count)
  /** For each place on the grid which of `places` it is, if hair is near it. */
  const asked = new Map<number, number>()
  const places: number[] = []
  const ask = (c: number, r: number) => {
    const key = r * COLUMNS + (c % COLUMNS)
    if (asked.has(key)) return
    asked.set(key, places.length / 3)
    const [az, y] = [(c % COLUMNS) * TURN, top - r * DROP]
    // At a shoulder there is an arm and no trunk that way.
    const far = head.wall(az, y) || 0.15
    places.push(centre[0] + far * Math.sin(az * RAD), y, centre[2] + far * Math.cos(az * RAD))
  }
  for (let v = 0; v < count; v++) {
    const [x, y, z] = [positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!]
    const down = Math.min(1, (from - y) / (from - rests))
    if (down <= 0) continue
    // Under the jaw there is no skull that the hair could go into.
    let free = smooth((jaw - y) / Math.max(0.01, jaw - rests))
    if (free < 1) {
      const { az, el, r } = head.toward([x, y, z])
      const off = (r - head.skull(az, el) - ON_SKULL * size) / (OFF_SKULL * size)
      free += (1 - free) * Math.min(1, Math.max(0, off))
    }
    trunk[v] = free * smooth(2 * down - 1)
    neck[v] = free * smooth(2 * down) - trunk[v]!
    if (!trunk[v]) continue
    const c = (((Math.atan2(x - centre[0], z - centre[2]) / RAD) % 360) + 360) % 360
    column[v] = c / TURN
    row[v] = Math.min(rows - 1.001, Math.max(0, (top - y) / DROP))
    const [left, up] = [Math.floor(column[v]!), Math.floor(row[v]!)]
    for (let corner = 0; corner < 4; corner++) ask(left + (corner & 1), up + (corner >> 1))
  }
  const torso = LIMBS.indexOf('torso')
  const skin = places.length ? nearestSkin(facts, places, (v) => facts.limb[v] === torso) : []
  const used = new Set([bones.head, bones.neck])
  for (const at of skin) {
    for (let k = at * 4; k < at * 4 + 4; k++) if (facts.weights[k]) used.add(bones.trunk[facts.joints[k]!]!)
  }
  return {
    bones: [...used],
    add(v, shares) {
      shares[bones.head]! += 1 - neck[v]! - trunk[v]!
      shares[bones.neck]! += neck[v]!
      if (!trunk[v]) return
      const [left, up] = [Math.floor(column[v]!), Math.floor(row[v]!)]
      const [across, down] = [column[v]! - left, row[v]! - up]
      for (let corner = 0; corner < 4; corner++) {
        const [right, below] = [corner & 1, corner >> 1]
        const share = trunk[v]! * (right ? across : 1 - across) * (below ? down : 1 - down)
        const at = skin[asked.get((up + below) * COLUMNS + ((left + right) % COLUMNS))!]! * 4
        for (let k = at; k < at + 4; k++) shares[bones.trunk[facts.joints[k]!]!]! += (share * facts.weights[k]!) / 255
      }
    },
  }
}

/** Hair as a part. No face shape moves it. `rests`: it is long enough to lie on the shoulders and the back. */
export function hairPart(
  facts: BodyFacts,
  head: Head,
  name: string,
  mesh: Mesh,
  { roughness, rests }: { roughness: number; rests?: boolean },
): Part {
  const positions = Float32Array.from(mesh.positions)
  const index = Uint32Array.from(mesh.index)
  const count = positions.length / 3
  const follow = rests ? byRest(facts, head, positions) : byHeight(facts, head, positions)
  const bones = new Uint8Array(count * 4)
  const weights = new Uint8Array(count * 4)
  const shares = new Float64Array(facts.skeleton.skinning.length)
  for (let v = 0; v < count; v++) {
    follow.add(v, shares)
    // The four largest, the largest first.
    let sum = 0
    const kept: number[] = []
    for (let k = 0; k < 4; k++) {
      let most = follow.bones[0]!
      for (const bone of follow.bones) if (shares[bone]! > shares[most]!) most = bone
      if (shares[most]! <= 0) break
      bones[v * 4 + k] = most
      kept.push(shares[most]!)
      sum += shares[most]!
      shares[most] = 0
    }
    let left = 255
    kept.forEach((share, k) => (left -= weights[v * 4 + k] = Math.round((share / sum) * 255)))
    // What rounding left over or took too much goes to the largest share, which can bear it.
    weights[v * 4]! += left
    for (const bone of follow.bones) shares[bone] = 0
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
