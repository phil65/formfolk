import { rgb } from '../figure/colors.js'
import type { BodyFacts, MaterialKind, Part } from '../figure/types.js'
import type { Color } from '../person/types.js'

/** One piece as a mesh, before the pieces of a garment become a `Part`. */
export interface Sheet {
  material: Part['material']
  /** x, y, z. */
  positions: number[]
  /** Four skinning joints a vertex and their shares, sum 1. */
  joints: number[]
  weights: number[]
  /** The skin vertices a vertex lies between, three each, and their shares: for the face shapes. -1: none. */
  skin: number[]
  share: number[]
  /** sRGB bytes, three a vertex. */
  colors: number[]
  index: number[]
  /** For each triangle the skin triangle it lies over, -1 for free cloth. */
  source: number[]
}

const ROUGHNESS: Partial<Record<MaterialKind, number>> = { cloth: 0.9, leather: 0.55 }

export function sheetOf(kind: MaterialKind = 'cloth'): Sheet {
  // Both sides are drawn: one looks into a sleeve, under a hem and into a shoe.
  const material = { kind, roughness: ROUGHNESS[kind] ?? 0.8, doubleSided: true }
  return { material, positions: [], joints: [], weights: [], skin: [], share: [], colors: [], index: [], source: [] }
}

/** The four joints that count most among weighted ones, their shares made to sum 1. */
export function fourOf(weighted: Map<number, number>): { joints: number[]; weights: number[] } {
  const kept = [...weighted]
    .filter(([, weight]) => weight > 0)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, 4)
  const sum = kept.reduce((total, [, weight]) => total + weight, 0)
  return {
    joints: [0, 1, 2, 3].map((k) => kept[k]?.[0] ?? kept[0]![0]),
    weights: [0, 1, 2, 3].map((k) => (kept[k]?.[1] ?? 0) / sum),
  }
}

/** The joints and weights of a point between skin vertices. */
export function weightsBetween(
  facts: BodyFacts,
  skin: readonly number[],
  share: readonly number[],
): { joints: number[]; weights: number[] } {
  const weighted = new Map<number, number>()
  skin.forEach((vertex, k) => {
    if (!share[k]) return
    for (let i = 0; i < 4; i++) {
      const joint = facts.joints[vertex * 4 + i]!
      weighted.set(joint, (weighted.get(joint) ?? 0) + share[k]! * facts.weights[vertex * 4 + i]!)
    }
  })
  return fourOf(weighted)
}

export interface Point {
  position: readonly [number, number, number]
  joints: readonly number[]
  weights: readonly number[]
  skin?: readonly number[]
  share?: readonly number[]
}

/** Adds a vertex and answers its number. */
export function addPoint(sheet: Sheet, point: Point, color: Color): number {
  const at = sheet.positions.length / 3
  sheet.positions.push(...point.position)
  sheet.joints.push(...point.joints)
  sheet.weights.push(...point.weights)
  sheet.skin.push(...(point.skin ?? [-1, -1, -1]))
  sheet.share.push(...(point.share ?? [0, 0, 0]))
  sheet.colors.push(...rgb(color))
  return at
}

/** Edges that only one triangle has, in the direction of that triangle, and which triangle it is. */
export function borderOf(index: readonly number[]): [number, number, number][] {
  const many = index.reduce((most, v) => Math.max(most, v), 0) + 1
  const seen = new Map<number, [number, number, number] | undefined>()
  for (let t = 0; t < index.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = index[t + k]!
      const b = index[t + ((k + 1) % 3)]!
      const key = a < b ? a * many + b : b * many + a
      seen.set(key, seen.has(key) ? undefined : [a, b, t / 3])
    }
  }
  const out: [number, number, number][] = []
  for (const edge of seen.values()) if (edge) out.push(edge)
  return out
}

/** Edges put end to end: each chain is a row of vertices, closed when its last edge comes back to its first. */
export function chainsOf(
  edges: readonly (readonly [number, number, ...number[]])[],
): { vertices: number[]; closed: boolean }[] {
  const next = new Map<number, number>()
  const entered = new Set<number>()
  for (const [a, b] of edges) {
    next.set(a, b)
    entered.add(b)
  }
  const chains: { vertices: number[]; closed: boolean }[] = []
  const used = new Set<number>()
  const walk = (start: number) => {
    const vertices = [start]
    used.add(start)
    let at = next.get(start)
    while (at !== undefined && !used.has(at)) {
      vertices.push(at)
      used.add(at)
      at = next.get(at)
    }
    chains.push({ vertices, closed: at === start })
  }
  const starts = [...next.keys()].sort((a, b) => a - b)
  for (const start of starts) if (!entered.has(start)) walk(start)
  for (const start of starts) if (!used.has(start)) walk(start)
  return chains
}
