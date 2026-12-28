import type { BodyFacts, Vec3 } from '../figure/types.js'
import { type JointName, type LimbName, LIMBS } from '../model/names.js'
import type { Region, Side } from './piece.js'

/** What the builder of clothes works out once about a body, beside its facts. */
export interface Body {
  facts: BodyFacts
  /** How many skin vertices. */
  count: number
  /** `Region.level` of every skin vertex: 0 at the base of the neck, 1 at the crotch, by height. */
  level: Float32Array
  /** The neighbours of skin vertex v: `list[start[v]]` to `list[start[v + 1] - 1]`. */
  near: { start: Uint32Array; list: Uint32Array }
  /** Normals smoothed over the skin: cloth pushed out along them does not fold in hollows. */
  normals: Float32Array
  /** Height of level 0 and of level 1, in metres. */
  top: number
  crotch: number
  /** The neck: height of its base, its length, how far back and forward it reaches (z), and its radius. */
  neck: { base: number; length: number; back: number; front: number; radius: number }
}

const bodies = new WeakMap<BodyFacts, Body>()

/** Where a joint is in the A-pose. */
export function jointAt(facts: BodyFacts, name: JointName): Vec3 {
  return facts.skeleton.joints.find((joint) => joint.name === name)!.rest
}

/** The first of the skinning joints that follows a joint: the one without a twist of its own. */
export function boneOf(facts: BodyFacts, name: JointName): number {
  const joint = facts.skeleton.joints.findIndex((one) => one.name === name)
  return facts.skeleton.skinning.findIndex(({ follows }) => follows === joint)
}

function neighbours(index: Uint32Array, count: number): Body['near'] {
  // Room for every edge of every triangle, then each neighbour once.
  const room = new Uint32Array(count + 1)
  for (const v of index) room[v + 1]! += 2
  for (let v = 0; v < count; v++) room[v + 1]! += room[v]!
  const all = new Uint32Array(room[count]!)
  const many = new Uint32Array(count)
  const add = (a: number, b: number) => {
    const from = room[a]!
    for (let i = 0; i < many[a]!; i++) if (all[from + i] === b) return
    all[from + many[a]!++] = b
  }
  for (let t = 0; t < index.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = index[t + k]!
      const b = index[t + ((k + 1) % 3)]!
      add(a, b)
      add(b, a)
    }
  }
  const start = new Uint32Array(count + 1)
  for (let v = 0; v < count; v++) start[v + 1] = start[v]! + many[v]!
  const list = new Uint32Array(start[count]!)
  for (let v = 0; v < count; v++) list.set(all.subarray(room[v]!, room[v]! + many[v]!), start[v]!)
  return { start, list }
}

export function smoothed(normals: Float32Array, near: Body['near'], passes: number): Float32Array {
  let now = Float32Array.from(normals)
  for (let pass = 0; pass < passes; pass++) {
    const next = Float32Array.from(now)
    for (let v = 0; v < near.start.length - 1; v++) {
      for (let i = near.start[v]!; i < near.start[v + 1]!; i++) {
        const w = near.list[i]! * 3
        next[v * 3]! += now[w]!
        next[v * 3 + 1]! += now[w + 1]!
        next[v * 3 + 2]! += now[w + 2]!
      }
      const length = Math.sqrt(next[v * 3]! ** 2 + next[v * 3 + 1]! ** 2 + next[v * 3 + 2]! ** 2) || 1
      for (let a = 0; a < 3; a++) next[v * 3 + a]! /= length
    }
    now = next
  }
  return now
}

export function bodyOf(facts: BodyFacts): Body {
  const known = bodies.get(facts)
  if (known) return known
  const count = facts.positions.length / 3
  const top = jointAt(facts, 'neck')[1]
  // A torso vertex's `along` is its height between the neck's base and the crotch: the lowest one says where that is.
  const torso = LIMBS.indexOf('torso')
  let low = -1
  for (let v = 0; v < count; v++) {
    if (facts.limb[v] !== torso || facts.along[v]! > 0.95) continue
    if (low < 0 || facts.along[v]! > facts.along[low]!) low = v
  }
  const crotch = top - (top - facts.positions[low * 3 + 1]!) / facts.along[low]!
  const level = new Float32Array(count)
  for (let v = 0; v < count; v++) level[v] = (top - facts.positions[v * 3 + 1]!) / (top - crotch)
  const neckLimb = LIMBS.indexOf('neck')
  let back = Infinity
  let front = -Infinity
  for (let v = 0; v < count; v++) {
    if (facts.limb[v] !== neckLimb) continue
    back = Math.min(back, facts.positions[v * 3 + 2]!)
    front = Math.max(front, facts.positions[v * 3 + 2]!)
  }
  const near = neighbours(facts.index, count)
  const body: Body = {
    facts,
    count,
    level,
    near,
    normals: smoothed(facts.normals, near, 3),
    top,
    crotch,
    neck: {
      base: top,
      length: jointAt(facts, 'head')[1] - top,
      back,
      front,
      radius: facts.measures.neck / (2 * Math.PI),
    },
  }
  bodies.set(facts, body)
  return body
}

/** The level of a height in metres over the bare sole. */
export const levelOf = (body: Body, height: number): number => (body.top - height) / (body.top - body.crotch)
/** The height of a level. */
export const heightOf = (body: Body, level: number): number => body.top - level * (body.top - body.crotch)

/** Which limbs of `LIMBS` a region means. */
export function limbsOf(region: { limb: Region['limb']; side?: Side }): number[] {
  if (region.limb === 'torso' || region.limb === 'neck') return [LIMBS.indexOf(region.limb)]
  const sides: Side[] = region.side ? [region.side] : ['left', 'right']
  return sides.map((side) => LIMBS.indexOf(`${region.limb}_${side}` as LimbName))
}
