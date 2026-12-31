import { LIMBS } from '../model/names.js'
import { type Body, limbsOf } from './body.js'
import type { Neckline, Region } from './piece.js'

/** The value of a bound for vertices that it does not speak of: far inside. */
const FAR = 1000

/** The bounds of a piece as numbers on the skin: a vertex is inside where all of them are above 0. */
export interface Fields {
  /** 1 for the skin vertices of a limb that the piece is cut from, -1 for all others. */
  member: Float32Array
  /** One for each bound, in the units of the bound; `FAR` where it does not apply. */
  bounds: Float32Array[]
  /** Which of `bounds` is the lowest `level` the piece ends at (free cloth hangs from there), or -1. */
  hem: number
  /** 1 for every skin vertex inside all bounds. */
  inside: Uint8Array
}

/** From -0.5 to 0.5: a share of a turn as the shortest way around. */
const wrapped = (turn: number) => turn - Math.round(turn)

type Value = (vertex: number) => number

/** The bounds of one region by a name that is the same for the same cut on another limb. */
function boundsOf(body: Body, region: Region): [string, Value][] {
  const { facts } = body
  const out: [string, Value][] = []
  const range = (name: string, given: [number, number] | undefined, open: [number, number], of: Value) => {
    if (!given) return
    if (given[0] > open[0]) out.push([`${name}>${given[0]}`, (v) => of(v) - given[0]])
    if (given[1] < open[1]) out.push([`${name}<${given[1]}`, (v) => given[1] - of(v)])
  }
  range('along', region.along, [0, 1], (v) => facts.along[v]!)
  range('level', region.level, [0, 9], (v) => body.level[v]!)
  range('height', region.height, [0, 9], (v) => facts.positions[v * 3 + 1]!)
  if (region.around) {
    const [from, to] = region.around
    const half = (to - from + (to < from ? 1 : 0)) / 2
    const centre = from + half
    out.push([`around${from}:${to}`, (v) => half - Math.abs(wrapped(facts.around[v]! - centre))])
  }
  return out
}

/** How far over the neck's base the middle of a round neck hole is, in lengths of the neck. */
const HOLE_UP = 0.35

/**
 * The cuts around a neck, each in metres from its edge and above 0 where cloth is: a round hole (a ball about a point
 * in the neck, so the hole is lower at the throat than at the nape), a slanted line above which nothing is, and a
 * notch down the front.
 */
function neckFields(body: Body, neck: Neckline): { value: Value; edge: boolean }[] {
  const { positions } = body.facts
  const { base, length, back, front, radius } = body.neck
  const middle = (front + back) / 2
  const out: { value: Value; edge: boolean }[] = []
  if (neck.wide !== undefined) {
    const wide = neck.wide * radius
    const centre = base + HOLE_UP * length
    const ahead = middle + (neck.forward ?? 0) * radius
    const aspect = neck.aspect ?? 1
    const drop = neck.drop ?? 0
    const span = Math.max(1e-6, front - back)
    const value: Value = (v) => {
      const x = positions[v * 3]! / aspect
      const frontness = drop ? Math.min(1, Math.max(0, (positions[v * 3 + 2]! - back) / span)) : 0
      // Above its middle the hole goes straight up: nothing of it is on the neck.
      const y = Math.min(0, positions[v * 3 + 1]! - centre) / (1 + drop * frontness)
      const z = positions[v * 3 + 2]! - ahead
      return Math.sqrt(x * x + y * y + z * z) - wide
    }
    out.push({ value, edge: true })
  }
  const [high, low] = [neck.back, neck.front]
  if (high !== undefined && low !== undefined) {
    const value: Value = (v) => {
      const share = (positions[v * 3 + 2]! - back) / (front - back)
      return base + length * (high + (low - high) * share) - positions[v * 3 + 1]!
    }
    // A band is measured from the hole and its notch; only without a hole from the line.
    out.push({ value, edge: neck.wide === undefined })
  }
  if (neck.v) {
    // As wide as the hole at the height of its middle, its tip below the throat.
    const tip = base - neck.v * length
    const slope = ((neck.v + HOLE_UP) * length) / ((neck.wide ?? 1.4) * radius)
    const value: Value = (v) =>
      Math.max(tip + slope * Math.abs(positions[v * 3]!) - positions[v * 3 + 1]!, 4 * (middle - positions[v * 3 + 2]!))
    out.push({ value, edge: true })
  }
  if (neck.square) {
    const halfW = neck.square.wide * radius
    const bottom = base - neck.square.deep * length
    const corner = 0.14 * radius
    const value: Value = (v) => {
      const dx = Math.abs(positions[v * 3]!) - (halfW - corner)
      const dy = bottom + corner - positions[v * 3 + 1]!
      const box = Math.sqrt(Math.max(dx, 0) ** 2 + Math.max(dy, 0) ** 2) + Math.min(Math.max(dx, dy), 0) - corner
      return Math.max(box, 4 * (middle - positions[v * 3 + 2]!))
    }
    out.push({ value, edge: true })
  }
  return out
}

/** Splits regions into the fewest groups where each limb appears at most once per group (preserving order). */
export function groupRegions(regions: readonly Region[]): Region[][] {
  const groups: { limbs: Set<number>; regions: Region[] }[] = []
  for (const region of regions) {
    const limbs = limbsOf(region)
    let placed = false
    for (const group of groups) {
      if (limbs.some((l) => group.limbs.has(l))) continue
      for (const l of limbs) group.limbs.add(l)
      group.regions.push(region)
      placed = true
      break
    }
    if (!placed) groups.push({ limbs: new Set(limbs), regions: [region] })
  }
  return groups.map((g) => g.regions)
}

/**
 * The bounds of regions (and of a line around the neck) on every skin vertex. A limb may be in one region per call;
 * use `groupRegions` when a piece lists multiple regions on the same limb.
 */
export function fieldsOf(body: Body, regions: readonly Region[], neck?: Neckline): Fields {
  const { count, facts } = body
  const mine: (Region | undefined)[] = LIMBS.map(() => undefined)
  for (const region of regions) for (const limb of limbsOf(region)) mine[limb] ??= region
  const member = new Float32Array(count)
  for (let v = 0; v < count; v++) member[v] = mine[facts.limb[v]!] ? 1 : -1
  // A bound says nothing of other limbs of the piece (far inside) and nothing at all of the rest of the body (0): a
  // point half way to a vertex that is no part of the piece is then inside or outside as its own half says.
  const blank = () => Float32Array.from(member, (is) => (is > 0 ? FAR : 0))
  const named = new Map<string, Float32Array>()
  for (const region of new Set(mine)) {
    if (!region) continue
    for (const [name, value] of boundsOf(body, region)) {
      let field = named.get(name)
      if (!field) named.set(name, (field = blank()))
      for (let v = 0; v < count; v++) if (mine[facts.limb[v]!] === region) field[v] = value(v)
    }
  }
  const bounds = [...named.values()]
  let hem = -1
  let lowest = -Infinity
  ;[...named.keys()].forEach((name, at) => {
    if (!name.startsWith('level<') || Number(name.slice(6)) <= lowest) return
    lowest = Number(name.slice(6))
    hem = at
  })
  if (neck) {
    const torso = LIMBS.indexOf('torso')
    const neckLimb = LIMBS.indexOf('neck')
    const about = (v: number) => facts.limb[v] === torso || facts.limb[v] === neckLimb
    const values = neckFields(body, neck)
    const fields = values.map(blank)
    const edge = neck.band === undefined ? undefined : blank()
    const band = (neck.band ?? 0) * body.neck.length
    for (let v = 0; v < count; v++) {
      if (!about(v)) continue
      let least = Infinity
      values.forEach(({ value, edge: counts }, i) => {
        fields[i]![v] = value(v)
        if (counts) least = Math.min(least, fields[i]![v]!)
      })
      if (edge) edge[v] = band - least
    }
    bounds.push(...fields)
    if (edge) bounds.push(edge)
  }
  const inside = new Uint8Array(count)
  for (let v = 0; v < count; v++) {
    if (member[v]! < 0) continue
    inside[v] = 1
    for (const field of bounds) {
      if (field[v]! > 0) continue
      inside[v] = 0
      break
    }
  }
  return { member, bounds, hem, inside }
}
