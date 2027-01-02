import { LIMBS } from '../model/names.js'
import { type Body, jointAt, limbsOf } from './body.js'
import { type Cloth, clip, clothOf, valueAt } from './cloth.js'
import { type Fields, fieldsOf } from './field.js'
import { hangFrom, type HungHulls, type VertexBudget } from './hang.js'
import type { Cut } from './piece.js'
import { addPoint, borderOf, chainsOf, type Sheet, sheetOf, weightsBetween } from './sheet.js'

/** The most that smoothing lifts cloth over where it would lie: what it spans between two hills of the body. */
const BRIDGE = 0.06
/** Near the neck, smoothing lifts cloth much less so necklines stay close to the nape and collarbones. */
const NECK_BRIDGE = 0.004
/** Metres that cloth lies over the garment under it, at least. */
export const OVER = 0.003
/** The least that a turned-in edge stays over the skin. */
const OVER_SKIN = 0.0008

/** A piece as a mesh, and the skin vertices that lie deep under it (1) when it hides what it covers. */
export interface Built {
  sheet: Sheet
  deep?: Uint8Array
  /** How far over the skin it lies at each skin vertex, in metres: for what sits on it. */
  reach: Float32Array
}

const clamp = (x: number) => Math.min(1, Math.max(0, x))

/** How far over the skin the cloth lies at each skin vertex that has a part in it: metres along the smoothed normal. */
function reachOf(body: Body, piece: Cut, involved: Uint8Array, under: Float32Array): Float32Array {
  const { facts, count, near, normals } = body
  const least = new Float32Array(count)
  for (let v = 0; v < count; v++) if (involved[v]) least[v] = piece.out
  for (const ease of piece.ease ?? []) {
    const limbs = limbsOf(ease.in)
    const span = ease.in.along ?? ease.in.level ?? ease.in.height
    const around = ease.in.around
    if (!span && !around) continue
    const of = ease.in.along ? facts.along : ease.in.level ? body.level : undefined
    const half = around ? (around[1] - around[0] + (around[1] < around[0] ? 1 : 0)) / 2 : 0
    const centre = around ? around[0] + half : 0
    for (let v = 0; v < count; v++) {
      if (!involved[v] || !limbs.includes(facts.limb[v]!)) continue
      if (around) {
        const d = facts.around[v]! - centre
        if (Math.abs(d - Math.round(d)) > half) continue
      }
      const share = span ? clamp(((of ? of[v]! : facts.positions[v * 3 + 1]!) - span[0]) / (span[1] - span[0])) : 1
      least[v]! += ease.out * share
    }
  }
  const mine: number[] = []
  for (let v = 0; v < count; v++) {
    if (!involved[v]) continue
    mine.push(v)
    least[v] = Math.max(least[v]!, under[v]! + OVER)
  }
  const { positions, limb } = facts
  const neckLimb = LIMBS.indexOf('neck')
  const torsoLimb = LIMBS.indexOf('torso')
  const bridge = new Float32Array(count).fill(BRIDGE)
  if (piece.neck) {
    for (const v of mine) {
      if (limb[v] === neckLimb) bridge[v] = NECK_BRIDGE
      else if (limb[v] === torsoLimb && body.level[v]! < 0.16) {
        const t = clamp((body.level[v]! - 0.02) / 0.14)
        bridge[v] = NECK_BRIDGE + (BRIDGE - NECK_BRIDGE) * t
      }
    }
  }
  let reach = Float32Array.from(least)
  let next = Float32Array.from(least)
  const lies = new Float32Array(count * 3)
  const passes = Number.isFinite(piece.smooth) ? Math.min(60, Math.max(0, Math.floor(piece.smooth!))) : 0
  for (let pass = 0; pass < passes; pass++) {
    for (const v of mine) {
      for (let a = 0; a < 3; a++) lies[v * 3 + a] = positions[v * 3 + a]! + reach[v]! * normals[v * 3 + a]!
    }
    for (const v of mine) {
      let x = 0
      let y = 0
      let z = 0
      let many = 0
      for (let i = near.start[v]!; i < near.start[v + 1]!; i++) {
        const w = near.list[i]!
        if (!involved[w]) continue
        x += lies[w * 3]!
        y += lies[w * 3 + 1]!
        z += lies[w * 3 + 2]!
        many++
      }
      if (!many) continue
      // Half way to the middle of its neighbours, but only as far as that is along its own normal and outwards.
      const along =
        (x / many - positions[v * 3]!) * normals[v * 3]! +
        (y / many - positions[v * 3 + 1]!) * normals[v * 3 + 1]! +
        (z / many - positions[v * 3 + 2]!) * normals[v * 3 + 2]!
      next[v] = Math.min(least[v]! + bridge[v]!, Math.max(least[v]!, (reach[v]! + along) / 2))
    }
    ;[reach, next] = [next, reach]
  }
  return reach
}

/** The skin triangles with a corner inside, cut at every bound. */
function cutOut(body: Body, fields: Fields): Cloth {
  const { index } = body.facts
  const triangles: number[] = []
  for (let t = 0; t < index.length / 3; t++) {
    if (fields.inside[index[t * 3]!] || fields.inside[index[t * 3 + 1]!] || fields.inside[index[t * 3 + 2]!]) {
      triangles.push(t)
    }
  }
  let cloth = clip(clothOf(index, triangles), fields.member)
  for (const bound of fields.bounds) cloth = clip(cloth, bound)
  return cloth
}

/** Vertices that are inside with all their neighbours: what lies a ring of triangles or more from the border. */
function deepOf(body: Body, inside: Uint8Array): Uint8Array {
  const { near } = body
  return Uint8Array.from(inside, (is, v) => {
    if (!is) return 0
    for (let i = near.start[v]!; i < near.start[v + 1]!; i++) if (!inside[near.list[i]!]) return 0
    return 1
  })
}

/** How often an edge is drawn towards its own middle. */
const STRAIGHTEN = 5

/**
 * The edges of a sheet made straighter: a cut goes through the skin's triangles one by one and comes out slightly
 * jagged. Each vertex of the border goes half of the way to the middle of its two neighbours there, a few times.
 * Answers how far each one was moved, for what is made from it afterwards.
 */
function straighten(sheet: Sheet, border: readonly (readonly [number, number, number])[]): Map<number, number[]> {
  const beside = new Map<number, number[]>()
  for (const [a, b] of border) {
    beside.set(a, [...(beside.get(a) ?? []), b])
    beside.set(b, [...(beside.get(b) ?? []), a])
  }
  // Where three edges meet, the border is no line: those stay.
  const line = [...beside].filter(([, others]) => others.length === 2)
  const before = new Map(line.map(([v]) => [v, sheet.positions.slice(v * 3, v * 3 + 3)]))
  for (let pass = 0; pass < STRAIGHTEN; pass++) {
    const next = line.map(([v, [a, b]]) =>
      [0, 1, 2].map(
        (axis) =>
          sheet.positions[v * 3 + axis]! / 2 + (sheet.positions[a! * 3 + axis]! + sheet.positions[b! * 3 + axis]!) / 4,
      ),
    )
    line.forEach(([v], i) => {
      for (let axis = 0; axis < 3; axis++) sheet.positions[v * 3 + axis] = next[i]![axis]!
    })
  }
  return new Map(
    line.map(([v]) => [v, [0, 1, 2].map((axis) => sheet.positions[v * 3 + axis]! - before.get(v)![axis]!)]),
  )
}

/**
 * A cut piece as a mesh: the skin inside its bounds, pushed out by `out` (and over what lies `under` it at each skin
 * vertex, in metres) and smoothed, its edges turned in, and free cloth below its hem.
 */
export function cutSheet(
  body: Body,
  piece: Cut,
  under: Float32Array,
  cuffDrop = 0,
  hulls?: HungHulls,
  budget?: VertexBudget,
): Built {
  const { facts, normals } = body
  const fields = fieldsOf(body, piece.from, piece.neck)
  const cloth = cutOut(body, fields)
  const count = cloth.skin.length / 3
  if (budget && count > budget.remaining) {
    const projected = budget.limit - budget.remaining + count
    throw new Error(
      `Custom garment "${budget.from}" would produce ${projected.toLocaleString('en-US')} vertices (limit ${budget.limit.toLocaleString('en-US')}): use fewer rings, pleats or pieces`,
    )
  }
  const involved = new Uint8Array(body.count)
  for (const v of cloth.skin) involved[v] = 1
  const reach = reachOf(body, piece, involved, under)

  const sheet = sheetOf(piece.material)
  /** A vertex of the cloth as a point `inwards` metres under where the cloth lies. */
  const pointOf = (vertex: number, inwards = 0) => {
    const skin = cloth.skin.slice(vertex * 3, vertex * 3 + 3)
    const share = cloth.share.slice(vertex * 3, vertex * 3 + 3)
    const position: [number, number, number] = [0, 0, 0]
    skin.forEach((v, k) => {
      const over = Math.max(Math.min(reach[v]!, OVER_SKIN), reach[v]! - inwards)
      for (let a = 0; a < 3; a++) position[a]! += share[k]! * (facts.positions[v * 3 + a]! + over * normals[v * 3 + a]!)
    })
    return { position, skin, share, ...weightsBetween(facts, skin, share) }
  }
  for (let v = 0; v < count; v++) addPoint(sheet, pointOf(v), piece.color)
  sheet.index.push(...cloth.index)
  sheet.source.push(...cloth.source)

  const hem = piece.hang?.length
    ? (fields.hemField ?? (fields.hem >= 0 ? fields.bounds[fields.hem]! : undefined))
    : undefined
  const onHem = (v: number) => hem !== undefined && Math.abs(valueAt(cloth, hem, v)) < 1e-5
  const border = borderOf(cloth.index)
  const moved = straighten(sheet, border)
  const free = border.filter(([a, b]) => onHem(a) && onHem(b))
  const turned = border.filter(([a, b]) => !(onHem(a) && onHem(b)))
  if (cuffDrop) {
    const legs = ['leg_left', 'leg_right', 'foot_left', 'foot_right'].map((limb) =>
      LIMBS.indexOf(limb as (typeof LIMBS)[number]),
    )
    const ankle = jointAt(facts, 'left_foot')[1]
    const cuff = new Map<number, number>()
    const end = (v: number) => {
      if (sheet.positions[v * 3 + 1]! > ankle + 0.07) return false
      return [0, 1, 2].some((k) => cloth.share[v * 3 + k]! > 0 && legs.includes(facts.limb[cloth.skin[v * 3 + k]!]!))
    }
    const lower = (v: number) => {
      let found = cuff.get(v)
      if (found === undefined) {
        const point = pointOf(v)
        point.position[1] -= cuffDrop
        moved.get(v)?.forEach((by, axis) => (point.position[axis]! += by))
        cuff.set(v, (found = addPoint(sheet, point, piece.color)))
      }
      return found
    }
    for (const [a, b] of border) {
      if (!end(a) || !end(b)) continue
      sheet.index.push(b, a, lower(a), b, lower(a), lower(b))
      sheet.source.push(-1, -1)
    }
  }
  if (piece.rim) {
    const inner = new Map<number, number>()
    const innerOf = (v: number) => {
      if (!inner.has(v)) {
        // Turned in from where its edge now is.
        const point = pointOf(v, piece.rim)
        moved.get(v)?.forEach((by, axis) => {
          point.position[axis]! += by
        })
        inner.set(v, addPoint(sheet, point, piece.color))
      }
      return inner.get(v)!
    }
    // An edge's rim goes where its triangle goes: under another garment both are left out.
    for (const [a, b, triangle] of turned) {
      sheet.index.push(b, a, innerOf(a), b, innerOf(a), innerOf(b))
      sheet.source.push(cloth.source[triangle]!, cloth.source[triangle]!)
    }
  }
  if (piece.hang?.length && free.length)
    hangFrom(body, sheet, chainsOf(free), piece.hang, under, piece.color, piece.tail, hulls, budget)

  const covered =
    piece.covers === 'all'
      ? fields.inside
      : piece.covers && fieldsOf(body, piece.covers).inside.map((is, v) => is & fields.inside[v]!)
  return covered ? { sheet, reach, deep: deepOf(body, covered) } : { sheet, reach }
}
