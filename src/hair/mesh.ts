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

/** How much a place goes with each of the skinning joints, added to what is there. */
type Shares = Float64Array
type Follow = (at: Vec3, shares: Shares) => void

/** The hair that hangs on the head and goes over to the neck, and below the shoulders to the chest, by height alone. */
function byHeight(facts: BodyFacts, head: Head): Follow {
  const { neck, chest, head: skull } = bonesOf(facts)
  const jaw = head.levels.chin + 0.02 * head.size
  const base = head.levels.neck
  return ([, y], shares) => {
    // A neck shorter than 4 cm under the jaw still has a span to go over in.
    const below = smooth((jaw - y) / Math.max(0.01, jaw - base - 0.03))
    const low = below * smooth((base + 0.03 - y) / 0.1)
    shares[skull]! += 1 - below
    shares[neck]! += below - low
    shares[chest]! += low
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

/** Degrees around and metres of height between the places at which the trunk is asked how it moves. */
const TURN = 10
const DROP = 0.025

/**
 * How the trunk moves behind a direction and a height: the shares of the skin there, mixed between places on a grid,
 * so locks beside each other stay beside each other. Over the shoulders it is as at their top.
 */
function trunkOf(facts: BodyFacts, head: Head, lowest: number) {
  const bones = bonesOf(facts)
  const torso = LIMBS.indexOf('torso')
  const [cx, , cz] = head.centre
  const top = head.levels.neck + 0.03
  const columns = 360 / TURN
  const rows = Math.max(0, Math.ceil((top - lowest) / DROP)) + 2
  const places: number[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const [az, y] = [column * TURN, top - row * DROP]
      // At a shoulder there is an arm and no trunk that way.
      const r = head.worn(az, y) || 0.15
      places.push(cx + r * Math.sin((az * Math.PI) / 180), y, cz + r * Math.cos((az * Math.PI) / 180))
    }
  }
  const skin = nearestSkin(facts, places, (v) => facts.limb[v] === torso)
  return (az: number, y: number, much: number, shares: Shares) => {
    const column = (((az % 360) + 360) % 360) / TURN
    const row = Math.min(rows - 1.001, Math.max(0, (top - y) / DROP))
    const [left, up] = [Math.floor(column), Math.floor(row)]
    for (let corner = 0; corner < 4; corner++) {
      const [right, below] = [corner & 1, corner >> 1]
      const share = (right ? column - left : 1 - column + left) * (below ? row - up : 1 - row + up)
      const at = skin[(up + below) * columns + ((left + right) % columns)]! * 4
      for (let k = at; k < at + 4; k++)
        shares[bones.trunk[facts.joints[k]!]!]! += (much * share * facts.weights[k]!) / 255
    }
  }
}

/**
 * Long hair rests on the shoulders and the back and moves with the skin it lies on. From there up to the ears it
 * goes over to the neck and the head, so a turned head winds it and does not draw it through a shoulder.
 */
function byRest(facts: BodyFacts, head: Head, positions: Float32Array): Follow {
  const bones = bonesOf(facts)
  const from = head.levels.earTop
  const rests = head.levels.neck + 0.05
  let lowest = from
  for (let i = 1; i < positions.length; i += 3) lowest = Math.min(lowest, positions[i]!)
  const trunk = trunkOf(facts, head, lowest)
  return ([x, y, z], shares) => {
    const down = Math.min(1, Math.max(0, (from - y) / (from - rests)))
    const [onHead, onTrunk] = [1 - smooth(2 * down), smooth(2 * down - 1)]
    shares[bones.head]! += onHead
    shares[bones.neck]! += 1 - onHead - onTrunk
    if (onTrunk) trunk((Math.atan2(x - head.centre[0], z - head.centre[2]) * 180) / Math.PI, y, onTrunk, shares)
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
  const follow = rests ? byRest(facts, head, positions) : byHeight(facts, head)
  const bones = new Uint8Array(count * 4)
  const weights = new Uint8Array(count * 4)
  const shares: Shares = new Float64Array(facts.skeleton.skinning.length)
  for (let v = 0; v < count; v++) {
    shares.fill(0)
    follow([positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!], shares)
    // The four largest, the largest first.
    let sum = 0
    const kept: number[] = []
    for (let k = 0; k < 4; k++) {
      let most = 0
      for (let bone = 1; bone < shares.length; bone++) if (shares[bone]! > shares[most]!) most = bone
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
