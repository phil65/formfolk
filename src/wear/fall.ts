import { normalsOf } from '../figure/mesh.js'
import { LIMBS } from '../model/names.js'
import { type Body, heightOf, jointAt, levelOf, smoothed } from './body.js'
import { farIn, type Flat, hullOf } from './hang.js'
import type { Falls } from './piece.js'

/** Directions around the trunk, and metres from one outline of it to the next. */
const TURNS = 64
const STEP = 0.015
/** The levels between which cloth begins to fall: over them it lies on the shoulders. */
const FROM = [0.12, 0.3] as const
/** The levels between which it ends: a top is cut from the skin down to the hips, below that are two legs. */
const TO = [0.92, 1] as const
/** Metres from the arms within which cloth goes over from the sleeve's skin to the fall. */
const ARM = 0.07
/** Metres that falling cloth comes back to the body on each metre down, in front and behind, and at the sides. */
const BACK = 0.12
const BACK_SIDE = 0.4
/** Levels over the edge where a shirt is tucked in, within which it comes back to the body, and the last of them. */
const GATHER = 0.22
const TUCKED = 0.06
/** Between the legs: shares of the way out to the fall up to which a point stays, and from which it goes. */
const INSIDE = [0.1, 0.25] as const
/** How much a thigh's skin looks away from the middle, as a cosine: up to here it stays, from here on it goes. */
const FACING = [-0.4, 0] as const
/** The level from which the trunk is between the legs. */
const CROTCH = 0.85
/** How often what stays there is spread to the skin around it, so cloth goes over to the fall in many small steps. */
const SPREAD = 15
/** Metres from the middle of the trunk up to which a point has no direction, and from which it has one. */
const MIDDLE = [0.03, 0.08] as const
/** How often the vertices slide on the fall, so what was the underside of a bust is spread over it. */
const SLIDE = 30
/** Beside the hips they do it less and less between these levels, but where cloth is so many metres off the skin. */
const HIPS_FROM = [0.5, 0.65] as const
const OFF = [0.015, 0.05] as const

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const ramp = (x: number, from: number, to: number) => {
  const t = clamp((x - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/** A direction as a number from 0 to 4, by plain division: the same on every engine, unlike an angle. */
function turnOf(x: number, z: number): number {
  const sum = Math.abs(x) + Math.abs(z)
  if (sum < 1e-9) return 0
  return z >= 0 ? (x >= 0 ? x / sum : 4 + x / sum) : 2 - x / sum
}
function directionOf(turn: number): Flat {
  const x = turn <= 1 ? turn : turn <= 3 ? 2 - turn : turn - 4
  const z = turn <= 2 ? 1 - turn : turn - 3
  const far = Math.sqrt(x * x + z * z)
  return [x / far, z / far]
}

/** A direction as a share of a turn, 0 the front: a polynomial for the angle (to 0.1 degrees), without a jump. */
function shareOf(x: number, z: number): number {
  const [wide, deep] = [Math.abs(x), Math.abs(z)]
  const most = Math.max(wide, deep)
  if (most < 1e-9) return 0
  const a = Math.min(wide, deep) / most
  const eighth = (a * (Math.PI / 4 + (1 - a) * (0.2447 + 0.0663 * a))) / (2 * Math.PI)
  const quarter = wide < deep ? eighth : 0.25 - eighth
  const half = z < 0 ? 0.5 - quarter : quarter
  return x < 0 ? 1 - half : half
}

/** The surface that cloth falls on: how far from the upright line through the trunk, by direction and height. */
interface Fall {
  centre: Flat
  far: (turn: number, y: number) => number
}

/** Where a triangle mesh is cut by a level plane: points of that line, for a list of heights from the top down. */
function slices(body: Body, limbs: readonly number[], top: number, many: number): Flat[][] {
  const { positions, index, limb } = body.facts
  const rows = Array.from({ length: many }, (): Flat[] => [])
  for (let t = 0; t < index.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      let a = index[t + k]!
      let b = index[t + ((k + 1) % 3)]!
      // The skin is closed: every edge is there once in each direction.
      if (a > b || !limbs.includes(limb[a]!) || !limbs.includes(limb[b]!)) continue
      if (positions[a * 3 + 1]! < positions[b * 3 + 1]!) [a, b] = [b, a]
      const high = positions[a * 3 + 1]!
      const low = positions[b * 3 + 1]!
      const last = Math.min(many - 1, Math.floor((top - low) / STEP))
      for (let row = Math.max(0, Math.ceil((top - high) / STEP)); row <= last; row++) {
        const share = high - low < 1e-9 ? 0 : (high - (top - row * STEP)) / (high - low)
        rows[row]!.push([
          positions[a * 3]! + share * (positions[b * 3]! - positions[a * 3]!),
          positions[a * 3 + 2]! + share * (positions[b * 3 + 2]! - positions[a * 3 + 2]!),
        ])
      }
    }
  }
  return rows
}

/** `until`: the level at which it is back at the body (`Falls.until`). */
function fallOf(body: Body, until?: number): Fall {
  const limbs = [LIMBS.indexOf('torso'), LIMBS.indexOf('leg_left'), LIMBS.indexOf('leg_right')]
  const hips = jointAt(body.facts, 'hips')[2]
  const centre: Flat = [0, hips]
  const top = heightOf(body, FROM[0])
  const many = Math.ceil((top - heightOf(body, TO[1])) / STEP) + 1
  const outlines = slices(body, limbs, top, many).map(hullOf)
  const directions = Array.from({ length: TURNS }, (_, k) => directionOf((4 * k) / TURNS))
  // An outline is spanned like a cloth: straight over the hollow between the breasts and along the spine.
  const rows = outlines.map((outline) => directions.map((direction) => farIn(outline, centre, direction)))
  const back = directions.map(([x]) => (BACK + (BACK_SIDE - BACK) * x * x * x * x) * STEP)
  const begins = Math.ceil((top - heightOf(body, 0.2)) / STEP)
  let fall = rows.map((row) => row.slice())
  for (let row = begins; row < many; row++) {
    for (let k = 0; k < TURNS; k++) fall[row]![k] = Math.max(rows[row]![k]!, fall[row - 1]![k]! - back[k]!)
  }
  for (let pass = 0; pass < 4; pass++) {
    fall = fall.map((row, r) =>
      row.map((own, k) => {
        const beside = row[(k + 1) % TURNS]! + row[(k + TURNS - 1) % TURNS]!
        const over = fall[Math.max(0, r - 1)]![k]! + fall[Math.min(many - 1, r + 1)]![k]!
        return Math.max(rows[r]![k]!, own / 2 + (beside + over) / 8)
      }),
    )
  }
  if (until !== undefined) {
    fall.forEach((row, r) => {
      const kept = 1 - ramp(levelOf(body, top - r * STEP), until - GATHER, until)
      for (let k = 0; k < TURNS; k++) row[k] = rows[r]![k]! + kept * (row[k]! - rows[r]![k]!)
    })
  }
  // One column more, so that the last direction goes over to the first.
  const wide = TURNS + 1
  const grid = new Float64Array(many * wide)
  fall.forEach((row, r) => {
    for (let k = 0; k < wide; k++) grid[r * wide + k] = row[k % TURNS]!
  })
  return {
    centre,
    far: (turn, y) => {
      const r = Math.min(many - 1.001, Math.max(0, (top - y) / STEP))
      const k = Math.min(TURNS - 1e-9, (turn * TURNS) / 4)
      const r0 = Math.floor(r)
      const k0 = Math.floor(k)
      const at = r0 * wide + k0
      const over = grid[at]! + (k - k0) * (grid[at + 1]! - grid[at]!)
      const below = grid[at + wide]! + (k - k0) * (grid[at + wide + 1]! - grid[at + wide]!)
      return over + (r - r0) * (below - over)
    },
  }
}

/** Numbers of the `mine` vertices, each so often half way to the mean of its neighbours. `down`: never up. */
function averaged(near: Body['near'], numbers: Float32Array, mine: readonly number[], passes: number, down = false) {
  let now = numbers
  for (let pass = 0; pass < passes; pass++) {
    const next = now.slice()
    for (const v of mine) {
      let sum = 0
      for (let n = near.start[v]!; n < near.start[v + 1]!; n++) sum += now[near.list[n]!]!
      const mean = (now[v]! + sum / (near.start[v + 1]! - near.start[v]!)) / 2
      next[v] = down ? Math.min(now[v]!, mean) : mean
    }
    now = next
  }
  return now
}

/** Where each skin vertex goes when the trunk is what a cloth that hangs from it looks like: x, y, z from its place. */
function fallen(body: Body, until?: number): Float32Array {
  const { count, near, level, normals } = body
  const { positions, limb } = body.facts
  const trunk = ['torso', 'leg_left', 'leg_right'].map((name) => LIMBS.indexOf(name as (typeof LIMBS)[number]))
  const arms = [LIMBS.indexOf('arm_left'), LIMBS.indexOf('arm_right')]
  const edge: number[] = []
  for (let v = 0; v < count; v++) {
    if (!trunk.includes(limb[v]!)) continue
    for (let i = near.start[v]!; i < near.start[v + 1]!; i++) {
      if (!arms.includes(limb[near.list[i]!]!)) continue
      edge.push(v)
      break
    }
  }
  const { centre, far: fallAt } = fallOf(body, until)
  const mine: number[] = []
  const share: number[] = []
  const goes = new Float32Array(count).fill(1)
  for (let v = 0; v < count; v++) {
    if (!trunk.includes(limb[v]!) || level[v]! <= FROM[0] || level[v]! >= TO[1]) continue
    let far = ARM * ARM
    for (const e of edge) {
      const y = positions[v * 3 + 1]! - positions[e * 3 + 1]!
      if (y > ARM || y < -ARM) continue
      const x = positions[v * 3]! - positions[e * 3]!
      const z = positions[v * 3 + 2]! - positions[e * 3 + 2]!
      far = Math.min(far, x * x + y * y + z * z)
    }
    const end = until === undefined ? TO : ([until - TUCKED, until] as const)
    const falls = ramp(level[v]!, ...FROM) * (1 - ramp(level[v]!, ...end)) * ramp(Math.sqrt(far), 0, ARM)
    if (falls <= 0) continue
    // Skin between the legs stays: its way out would go through a thigh.
    const leg = limb[v] !== trunk[0]
    if (leg || level[v]! > CROTCH) {
      const [x, z] = [positions[v * 3]! - centre[0], positions[v * 3 + 2]! - centre[1]]
      const out = Math.sqrt(x * x + z * z) || 1e-9
      goes[v] = ramp(out / fallAt(turnOf(x, z), positions[v * 3 + 1]!), ...INSIDE)
      if (leg) goes[v]! *= ramp((x * normals[v * 3]! + z * normals[v * 3 + 2]!) / out, ...FACING)
    }
    mine.push(v)
    share.push(falls)
  }
  const spread = averaged(near, goes, mine, SPREAD, true)
  mine.forEach((v, i) => (share[i]! *= spread[v]!))
  /** How much further out than a point the fall is, as a factor. */
  const outOf = (x: number, y: number, z: number) =>
    Math.max(1, fallAt(turnOf(x, z), y) / (Math.sqrt(x * x + z * z) || 1))
  // A hem beside the hips keeps the joints it has there: what slid up from the thigh would go with the thigh.
  const wanted = new Float32Array(count)
  mine.forEach((v, i) => {
    const [x, y, z] = [positions[v * 3]! - centre[0], positions[v * 3 + 1]!, positions[v * 3 + 2]! - centre[1]]
    const off = ramp((outOf(x, y, z) - 1) * Math.sqrt(x * x + z * z), ...OFF)
    wanted[v] = share[i]! * Math.max(off, 1 - ramp(level[v]!, ...HIPS_FROM))
  })
  const slides = averaged(near, wanted, mine, 4)
  const now = Float32Array.from(positions)
  const next = Float32Array.from(positions)
  for (let pass = 0; pass <= SLIDE; pass++) {
    for (let i = 0; i < mine.length; i++) {
      const v = mine[i]!
      // What does not slide is in its place after the first pass.
      if (pass > 0 && slides[v]! < 0.001) continue
      const at = v * 3
      let [x, y, z] = [positions[at]!, positions[at + 1]!, positions[at + 2]!]
      if (pass > 0) {
        // Half way to the middle of its neighbours.
        const from = near.start[v]!
        const half = 0.5 / (near.start[v + 1]! - from)
        let [mx, my, mz] = [now[at]! / 2, now[at + 1]! / 2, now[at + 2]! / 2]
        for (let n = from; n < near.start[v + 1]!; n++) {
          const w = near.list[n]! * 3
          mx += half * now[w]!
          my += half * now[w + 1]!
          mz += half * now[w + 2]!
        }
        x += slides[v]! * (mx - x)
        y += slides[v]! * (my - y)
        z += slides[v]! * (mz - z)
      }
      x -= centre[0]
      z -= centre[1]
      const out = outOf(x, y, z)
      next[at] = positions[at]! + share[i]! * (centre[0] + x * out - positions[at]!)
      next[at + 1] = positions[at + 1]! + share[i]! * (y - positions[at + 1]!)
      next[at + 2] = positions[at + 2]! + share[i]! * (centre[1] + z * out - positions[at + 2]!)
    }
    now.set(next)
  }
  for (let i = 0; i < now.length; i++) now[i]! -= positions[i]!
  return now
}

/** What `fallen` answered, by its `until`: the same for every share. */
const known = new WeakMap<Body, Map<number | undefined, Float32Array>>()

function fallenOnce(body: Body, until?: number): Float32Array {
  let mine = known.get(body)
  if (!mine) known.set(body, (mine = new Map()))
  let by = mine.get(until)
  if (!by) mine.set(until, (by = fallen(body, until)))
  return by
}

/** Clothes that fall, worn over each other, as ways of falling and how much of each: a tucked one adds what it falls more. */
export function mixOf(worn: readonly Falls[]): Falls[] {
  const mix: Falls[] = []
  let sum = 0
  for (const falls of [...worn].sort((a, b) => (b.until ?? Infinity) - (a.until ?? Infinity) || b.share - a.share)) {
    if (falls.share <= sum) continue
    mix.push({ ...falls, share: falls.share - sum })
    sum = falls.share
  }
  return mix
}

/**
 * The body as cloth that falls sees it: chest, belly and shoulder blades go on straight down instead of back. Cloth
 * that is cut from it and pushed out over it hangs, and keeps the joints of the skin it was. `mix`: from `mixOf`.
 */
export function fallingBody(body: Body, mix: readonly Falls[]): Body {
  if (!mix.length) return body
  const { facts, count } = body
  const by = new Float32Array(count * 3)
  for (const { share, until } of mix) {
    const all = fallenOnce(body, until)
    for (let i = 0; i < by.length; i++) by[i]! += share * all[i]!
  }
  const positions = facts.positions.map((x, i) => x + by[i]!)
  const normals = normalsOf(positions, facts.index)
  // The places on the limbs go with the vertices, so a hem, a row of buttons and a jacket's front edge stay straight.
  const [level, along, around] = [body.level.slice(), facts.along.slice(), facts.around.slice()]
  const torso = LIMBS.indexOf('torso')
  const middle = jointAt(facts, 'hips')[2]
  const turnAt = (at: Float32Array, v: number) => shareOf(at[v * 3]!, at[v * 3 + 2]! - middle)
  for (let v = 0; v < count; v++) {
    if (!by[v * 3] && !by[v * 3 + 1] && !by[v * 3 + 2]) continue
    level[v] = levelOf(body, positions[v * 3 + 1]!)
    if (facts.limb[v] !== torso) continue
    along[v]! += level[v]! - body.level[v]!
    const [x, z] = [facts.positions[v * 3]!, facts.positions[v * 3 + 2]! - middle]
    const turned = turnAt(positions, v) - turnAt(facts.positions, v)
    const turn = around[v]! + (turned - Math.round(turned)) * ramp(Math.sqrt(x * x + z * z), ...MIDDLE)
    around[v] = turn - Math.floor(turn)
  }
  return {
    ...body,
    facts: { ...facts, positions, normals, along, around },
    level,
    normals: smoothed(normals, body.near, 3),
  }
}
