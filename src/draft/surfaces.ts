/** What flat pieces, cloth and hair are laid on: a head, and a trunk. */
import { add, cross, length, scaled, sub, unit } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import { onRing, type Ring } from './mesh.js'
import { around, clamp, valueAt } from './tools.js'
import type { HeadDraft, TrunkDraft } from './types.js'

/** An egg fuller at its corners, seen from the front. */
const FULL = 0.045

/** The head as a surface around its middle. `half` of its height is the unit of everything on it. */
export class Head {
  readonly middle: number
  readonly half: number
  readonly #wide: number
  readonly #deep: number

  constructor(
    readonly draft: HeadDraft,
    height: number,
  ) {
    this.half = draft.tall / 2
    this.middle = draft.middle ?? height - this.half
    this.#wide = draft.wide / 2
    this.#deep = draft.deep / 2
  }

  get box(): boolean {
    return this.draft.kind === 'box'
  }

  /** Where the surface is in a direction (of length 1, y up, z to the front). */
  at(way: Vec3): Vec3 {
    if (this.box) return add([0, this.middle, 0], scaled(way, this.#reach(way)))
    const [x, y, z] = way
    const f = 1 + 4 * FULL * (x * x * y * y + 0.5 * y * y * z * z)
    // Wider below the middle: cheeks.
    const cheeks = 1 - (this.draft.cheeks ?? 0) * 2.6 * y * (1 - y * y)
    return [x * this.#wide * f * cheeks, this.middle + y * this.half * f, z * this.#deep * f * cheeks]
  }

  /** How far a box with round edges goes in a direction: steps as long as there is room for sure. */
  #reach(way: Vec3): number {
    const round = Math.min(this.draft.round ?? 0, this.#wide, this.half, this.#deep)
    const core = [this.#wide - round, this.half - round, this.#deep - round] as const
    let far = 0
    for (let i = 0; i < 60; i++) {
      const q = way.map((x, a) => Math.abs(x * far) - core[a]!) as [number, number, number]
      const out = length(q.map((x) => Math.max(x, 0)) as [number, number, number])
      const step = round - out - Math.min(Math.max(...q), 0)
      far += step
      if (step < 1e-7) break
    }
    return far
  }

  /** The direction that goes straight out of the surface there. */
  out(way: Vec3): Vec3 {
    const side = unit(Math.abs(way[1]) < 0.9 ? cross([0, 1, 0], way) : cross([0, 0, 1], way))
    const up = cross(way, side)
    const near = (by: Vec3) => this.at(unit(add(way, scaled(by, 0.01))))
    const here = this.at(way)
    return unit(cross(sub(near(side), here), sub(near(up), here)))
  }

  /** The direction to a place in the face, given as seen from the front. */
  way(x: number, y: number): Vec3 {
    const goal = [x * this.half, y * this.half] as const
    let [a, b] = [x, y]
    let way: Vec3 = [0, 0, 1]
    for (let i = 0; i < 16; i++) {
      const flat = Math.sqrt(a * a + b * b)
      if (flat > 0.97) [a, b] = [(a * 0.97) / flat, (b * 0.97) / flat]
      way = [a, b, Math.sqrt(1 - a * a - b * b)]
      const at = this.at(way)
      a += (goal[0] - at[0]) / this.half
      b += (goal[1] - (at[1] - this.middle)) / this.half
    }
    return way
  }

  /** A place in the face, `over` the skin (in halves of the head's height, as `x` and `y`). */
  face(x: number, y: number, over = 0): Vec3 {
    if (this.box) return [x * this.half, this.middle + y * this.half, this.#deep + over * this.half]
    const way = this.way(x, y)
    return add(this.at(way), scaled(this.out(way), over * this.half))
  }

  /** The flat plane that touches the face at a place, turned up a little: where an eye lies. */
  plane(x: number, y: number): { at: Vec3; out: Vec3; across: Vec3; up: Vec3 } {
    const way = this.way(x, y)
    const out: Vec3 = this.box ? [0, 0, 1] : unit(add(this.out(way), [0, 0, 0.2]))
    const across = unit(cross([0, 1, 0], out))
    return { at: this.box ? this.face(x, y) : this.at(way), out, across, up: cross(out, across) }
  }
}

/** A direction from the middle of the head: degrees to the left of the front, and how high (-1 to 1). */
export function wayTo(turn: number, high: number): Vec3 {
  const [c, s] = around(turn / 360)
  const flat = Math.sqrt(Math.max(0, 1 - high * high))
  return [s * flat, high, c * flat]
}

const SQUARE = 0.05
/** A millimetre: nothing is thinner. */
const THIN = 0.001

/** The trunk: a bell around the middle, every outline of it level. */
export class Trunk {
  readonly top: number
  readonly bottom: number
  readonly #round: readonly [number, number]

  constructor(
    readonly draft: TrunkDraft,
    bones: { height: number; hip: number; shoulder: number },
  ) {
    this.top = draft.top ?? bones.shoulder
    this.bottom = draft.bottom ?? bones.hip - 0.035 * bones.height
    this.#round = draft.round ?? [0.05 * bones.height, 0.035 * bones.height]
  }

  /** Its outline at a height, `out` metres wider all around. */
  ring(y: number, out: number): Ring {
    const [top, bottom] = this.#round
    // The shoulders are round, and the crotch closes under the hips.
    const above = clamp((y - (this.top - top)) / Math.max(top, THIN))
    const below = clamp((this.bottom + bottom - y) / Math.max(bottom, THIN))
    const round = Math.sqrt(1 - 0.75 * above * above) * Math.sqrt(1 - 0.8 * below * below)
    const wide = valueAt(this.draft.wide, y) / 2
    const deep = wide * (this.draft.deep ?? 0.76)
    // What lies inside of it stays inside, and never comes out on the other side.
    const half = (size: number) => Math.max(size + out, THIN) * round
    return { at: [0, y, 0], u: [half(wide), 0, 0], v: [0, 0, half(deep)], square: this.draft.square ?? SQUARE }
  }

  /** A place on its front at a height, as seen from there. */
  front(x: number, y: number, out: number): Vec3 {
    const ring = this.ring(y, out)
    const wide = Math.max(ring.u[0], 1e-6)
    let share = 0.25
    for (let i = 0; i < 12; i++) share = clamp(share + (onRing(ring, share)[0] - x) / (6 * wide), 0.02, 0.48)
    return onRing(ring, share)
  }

  /** How long the outline is at a height. */
  girth(y: number): number {
    const ring = this.ring(y, 0)
    const places = Array.from({ length: 49 }, (_, i) => onRing(ring, i / 48))
    return places.slice(1).reduce((sum, place, i) => sum + length(sub(place, places[i]!)), 0)
  }
}
