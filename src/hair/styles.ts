import { mix, type Rgb } from '../figure/colors.js'
import { chance } from '../person/dice.js'
import { add, cross, dot, scaled, sub, unit } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import type { HairStyle } from '../person/types.js'
import {
  anglesOf,
  awayFrom,
  between,
  hump,
  lerp,
  lockOf,
  type Origin,
  parting,
  rootsOf,
  smooth,
  varied,
  whorl,
} from './flow.js'
import { hang } from './fall.js'
import { direction, type Head, LONGEST } from './head.js'
import type { Lock } from './lock.js'
import type { Wall } from './wall.js'

const RAD = Math.PI / 180

/** What a style is made from: the hair's fields with nothing left out, and who it is for. */
export interface HairGiven {
  length: number
  volume: number
  part: 'left' | 'middle' | 'right'
  color: Rgb
  /** Words for the dice: the same person has the same hair. */
  seed: (string | number)[]
}

/** A head of hair as data: the layer that lies on the skull, and the locks over it. */
export interface Hairdo {
  /** Metres the closed layer stands over the skull, by direction and the share from the crown to the hairline. */
  lift(az: number, down: number): number
  /** How far the hairline fades into the skin, 0 to 1: stubble fades, combed hair ends. */
  fade: number
  /** How much of the skin's colour the closed layer has: stubble lets the scalp show. */
  scalp: number
  /** How deep in a hollow a place of the closed layer is, 0 to 1: it is drawn darker. Left out: nowhere. */
  hollow?(az: number, down: number, lift: number): number
  /** How dull: 1 is matt. */
  roughness: number
  /** It lies on the shoulders and the back, and moves with them there. Left out: it only hangs. */
  rests?: boolean
  locks: Lock[]
  /** Balls of hair (a knot, a curl): where, how large, and their colour if it is not the closed layer's. */
  balls?: { centre: Vec3; radius: number; color?: Rgb }[]
}

export type Styler = (head: Head, given: HairGiven) => Hairdo

/** The share from the crown (0) to the hairline (1) of a direction; beyond 1 below the hairline. */
const downOf = (head: Head, az: number, el: number) => (90 - el) / (90 - head.hairline(az))
/** +1 with the parting on the person's left, -1 on their right, 0 in the middle. */
const sideOf = (given: HairGiven) => (given.part === 'left' ? 1 : given.part === 'right' ? -1 : 0)

interface Tiles {
  origin: Origin
  /** Degrees between rows of roots, and metres between roots in a row. */
  rows: number
  apart: number
  /** Metres from root to tip, for a root. */
  length(az: number, el: number, down: number): number
  /** Metres across at its widest. */
  wide: number
  /** Metres its ridge stands over the closed layer, and how far the tip stands off it, in ridges, for a direction. */
  high: number
  tips(az: number): number
  points: number
  /** Degrees the tips may hang over the hairline, for a direction around. */
  spill(az: number): number
  /** Hair that is drawn together runs towards the origin, not away from it. */
  inwards?: boolean
}

/** Locks like the tiles of a roof: each starts under the one before it and ends over the next. */
function tiles(head: Head, given: HairGiven, hairdo: Pick<Hairdo, 'lift'>, the: Tiles): Lock[] {
  const roots = rootsOf(head, { rows: the.rows, apart: the.apart, seed: given.seed })
  return roots.flatMap((root, k) => {
    const { az, el } = anglesOf(root)
    const who = [...given.seed, 'lock', k]
    const color = varied(given.color, 0.12, ...who)
    const origin = the.origin(root)
    const reach = Math.acos(Math.max(-1, Math.min(1, dot(origin, root)))) * head.skull(az, el)
    const wish = the.length(az, el, downOf(head, az, el)) * lerp(0.85, 1.15, smooth((k % 7) / 6))
    const length = the.inwards ? Math.min(wish, reach + 0.01) : wish
    const way = the.inwards ? awayFrom(root, origin) : awayFrom(origin, root)
    return lockOf(head, {
      root,
      axis: way,
      length,
      step: length / (the.points - 1),
      spill: the.spill(az),
      lift: (gone, a, e) => {
        const t = gone / length
        const base = Math.max(hairdo.lift(a, Math.min(1, downOf(head, a, e))), 0.002 * head.size)
        // The edges lie in the closed layer and the ridge over it; only the tip comes free.
        return base + the.high * (0.5 * (smooth(t / 0.3) - 1) + the.tips(az) * smooth((t - 0.45) / 0.55))
      },
      wide: (t) => the.wide * ((the.inwards ? 0.05 : 0.35) + (the.inwards ? 0.95 : 0.65) * hump(t, 0.25, 0.25)),
      thick: (t) => the.high * (0.3 + 0.7 * hump(t, 0.2, 0.35)),
      color: varied(color, 0.05, ...who, 'root'),
      tip: varied(color, 0.1, ...who, 'tip'),
    })
  })
}

const buzz: Styler = (head, given) => ({
  lift: (_, down) => head.size * lerp(0.0015, 0.006, given.length) * Math.min(1, (1 - down) * 8 + 0.2),
  fade: lerp(0.8, 0.5, given.length),
  scalp: lerp(0.45, 0.12, given.length),
  roughness: 0.85,
  locks: [],
})

const crop: Styler = (head, given) => {
  const s = head.size
  const top = s * lerp(0.007, 0.016, given.length) * lerp(0.75, 1.35, given.volume)
  const hairdo = {
    lift: (_: number, down: number) =>
      top * lerp(1, 0.3, smooth((down - 0.3) / 0.6)) * Math.min(1, (1 - down) * 10 + 0.15),
    fade: 0.3,
    scalp: 0,
    roughness: 0.6,
  }
  const locks = tiles(head, given, hairdo, {
    origin: whorl(180 - 30 * sideOf(given), 62),
    rows: 8,
    apart: 0.013 * s,
    length: (_, __, down) => s * lerp(0.05, 0.085, given.length) * lerp(1.1, 0.7, smooth(down)),
    wide: 0.02 * s,
    high: 0.004 * s,
    tips: (az) => lerp(0.3, 1.2, given.volume) * lerp(3, 1, smooth(Math.abs(az) / 60)),
    points: 6,
    spill: (az) => lerp(5, 0.5, smooth(Math.abs(az) / 50)),
  })
  return { ...hairdo, locks }
}

const side: Styler = (head, given) => {
  const s = head.size
  const to = sideOf(given) || 1
  const top = s * lerp(0.008, 0.02, given.volume) * lerp(0.8, 1.2, given.length)
  const line = parting(direction(32 * to, head.hairline(32 * to) + 4), direction(150 * to, 62))
  const hairdo = {
    lift: (_: number, down: number) =>
      top * lerp(1, 0.35, smooth((down - 0.35) / 0.6)) * Math.min(1, (1 - down) * 10 + 0.15),
    fade: 0.2,
    scalp: 0,
    roughness: 0.5,
  }
  const locks = tiles(head, given, hairdo, {
    origin: line,
    rows: 8,
    apart: 0.013 * s,
    length: (_, __, down) => s * lerp(0.07, 0.12, given.length) * lerp(1.15, 0.6, smooth(down)),
    wide: 0.02 * s,
    high: 0.004 * s,
    tips: () => lerp(0.1, 0.8, given.volume),
    points: 7,
    spill: (az) => lerp(7, 0.5, smooth(Math.abs(az) / 50)),
  })
  return { ...hairdo, locks }
}

interface Curtain {
  /** The parting the hair falls from: its front and back end. */
  line: [Vec3, Vec3]
  /** Where the first lock comes down on the person's left and on their right, in degrees from the front. */
  front: [number, number]
  /** Metres between locks around the head. */
  apart: number
  /** The height over the floor at which a lock ends. */
  until(az: number, k: number): number
  /** Metres the hair stands off the closed layer at the sides. */
  full: number
  wide: number
  thick: number
  /** How wide the tips are against the lock: 1 is cut straight, 0 runs out to a point. */
  blunt: number
  /** Where around the body a lock hangs at a height, and how far out: see `Fall`. */
  around(az: number, y: number): number
  out(y: number): number
  on: Wall
  /** Layers below the outer one: each a little shorter, darker and nearer to the head. */
  under: number
  /** Metres from one layer to the next where they lie on the body. */
  deep: number
}

/** Long hair: locks from a parting over the head, down both sides and the back, hanging from where the head ends. */
function curtain(head: Head, given: HairGiven, hairdo: Pick<Hairdo, 'lift'>, the: Curtain): Lock[] {
  const s = head.size
  const [left, right] = the.front
  const span = 360 - left - right
  const count = Math.round((span * (Math.PI / 180) * head.skull(90, -10)) / the.apart)
  const locks: Lock[] = []
  for (let layer = 0; layer <= the.under; layer++) {
    for (let k = 0; k < count; k++) {
      const who = [...given.seed, 'curtain', layer, k]
      const az = left + (span * (k + 0.5 * (layer % 2) + 0.4 * (chance(...who) - 0.5))) / (count - 0.5)
      const around = ((az + 180) % 360) - 180
      const aim = direction(around, -5)
      // Hair beside the face comes from the front of the parting, hair at the back from its end at the crown.
      const from = between(the.line[0], the.line[1], smooth((Math.abs(around) - 35) / 95))
      const color = varied(given.color, 0.12, ...who, 'color')
      const inner = layer * 0.005 * s
      // Beside the face one looks along the locks, not at them: they are broader there, or skin shows between.
      const broad = the.wide * lerp(1.6, 1, smooth((Math.abs(around) - 45) / 35))
      locks.push(
        lockOf(head, {
          root: between(from, aim, 0.02 + 0.04 * chance(...who, 'root')),
          axis: awayFrom(from, aim),
          length: 1.2,
          step: 0.016 * s,
          lift: (gone, a, e) => {
            const base = Math.max(hairdo.lift(a, Math.min(1, downOf(head, a, e))), 0.002 * s)
            return base - inner + the.thick * (smooth(gone / (0.03 * s)) - 0.6) + the.full * smooth((70 - e) / 70)
          },
          wide: (t) => broad * (0.5 + 0.5 * smooth(t / 0.15)) * lerp(1, the.blunt, smooth((t - 0.75) / 0.25)),
          thick: (t) =>
            the.thick * (0.4 + 0.6 * smooth(t / 0.15)) * lerp(1, 0.5 + 0.5 * the.blunt, smooth((t - 0.8) / 0.2)),
          color: mix(varied(color, 0.05, ...who, 'root'), [0, 0, 0], 0.06 * layer),
          tip: mix(varied(color, 0.1, ...who, 'tip'), [0, 0, 0], 0.06 * layer),
          fall: {
            below: () => -16,
            until: the.until(around, k) + layer * 0.012 * s,
            step: 0.022 * s,
            around: the.around,
            out: the.out,
            on: the.on,
            clear: 0.0035 * s + (the.under - layer) * the.deep,
          },
        }),
      )
    }
  }
  return locks
}

/** The parting: from the hairline back to the crown, on a side or in the middle. */
function partingOf(head: Head, to: number): [Vec3, Vec3] {
  const front = 22 * to
  return [direction(front, head.hairline(front) + 3), direction(to ? 150 * to : 180, to ? 64 : 58)]
}

const bob: Styler = (head, given) => {
  const s = head.size
  const to = sideOf(given)
  const top = s * lerp(0.005, 0.012, given.volume)
  const hairdo = {
    lift: (_: number, down: number) => top * Math.min(1, (1 - down) * 10 + 0.15),
    fade: 0.15,
    scalp: 0,
    roughness: 0.45,
  }
  const { levels } = head
  // A bob ends over the shoulders, however long: hair that lies on them is `long`.
  const hem = lerp(levels.earBottom - 0.015 * s, levels.chin - 0.03 * s, given.length)
  const locks = curtain(head, given, hairdo, {
    line: partingOf(head, to),
    front: to > 0 ? [52, 28] : to < 0 ? [28, 52] : [42, 42],
    apart: 0.013 * s,
    until: (az, k) => hem - 0.012 * s * smooth(1 - Math.abs(az) / 90) + 0.005 * s * chance(...given.seed, 'hem', k),
    full: s * lerp(0.01, 0.022, given.volume),
    wide: 0.026 * s,
    thick: 0.007 * s,
    blunt: 0.8,
    around: (az) => az,
    // The ends turn in, towards the neck.
    out: (y) => 1 - 0.22 * smooth((hem + 0.07 * s - y) / (0.08 * s)),
    // It ends over the shoulders: a shirt there would only spread its tips.
    on: head.wall,
    under: 1,
    deep: 0.0025 * s,
  })
  return { ...hairdo, locks }
}

const long: Styler = (head, given) => {
  const s = head.size
  const to = sideOf(given)
  const top = s * lerp(0.004, 0.011, given.volume)
  const hairdo = {
    lift: (_: number, down: number) => top * Math.min(1, (1 - down) * 10 + 0.15),
    fade: 0.15,
    scalp: 0,
    roughness: 0.42,
    rests: true,
  }
  const { levels } = head
  const hem = lerp(levels.neck - 0.07, levels.chest - LONGEST, given.length)
  const locks = curtain(head, given, hairdo, {
    line: partingOf(head, to),
    front: to > 0 ? [52, 30] : to < 0 ? [30, 52] : [42, 42],
    apart: 0.014 * s,
    until: (az, k) => hem + 0.025 * smooth(1 - Math.abs(az) / 100) + 0.01 * chance(...given.seed, 'hem', k),
    full: s * lerp(0.008, 0.018, given.volume),
    wide: 0.034 * s,
    thick: 0.007 * s,
    blunt: 0.6,
    // At the shoulders the hair gives way to them: all of it goes behind, what hung beside the face too. Below them
    // it spreads over the back.
    around: (az, y) => {
      const behind = smooth((levels.earBottom + 0.02 - y) / (levels.earBottom - levels.neck - 0.025))
      const spread = smooth((levels.neck - 0.04 - y) / 0.14)
      const wide = Math.abs(az)
      const first = lerp(128, 112, spread)
      const to = Math.max(wide, 180 - ((180 - first) * (180 - wide)) / 150)
      return (Math.sign(az) || 1) * lerp(wide, to, behind)
    },
    out: () => 1,
    on: head.worn,
    under: 1,
    deep: 0.007 * s,
  })
  return { ...hairdo, locks }
}

/** Hair drawn back to one place at the back of the head: the layer, the locks that run there, and the place. */
function drawnBack(head: Head, given: HairGiven, el: number) {
  const s = head.size
  const top = s * lerp(0.003, 0.009, given.volume)
  const hairdo = {
    lift: (_: number, down: number) => top * Math.min(1, (1 - down) * 10 + 0.2),
    fade: 0.25,
    scalp: 0,
    roughness: 0.4,
  }
  const locks = tiles(head, given, hairdo, {
    origin: whorl(180, el),
    inwards: true,
    rows: 9,
    apart: 0.014 * s,
    length: () => 0.1 * s,
    wide: 0.02 * s,
    high: 0.0035 * s,
    tips: () => 0,
    points: 7,
    spill: () => 1,
  })
  return { hairdo, locks, at: direction(180, el) }
}

const bun: Styler = (head, given) => {
  const s = head.size
  const el = 28
  const { hairdo, locks, at } = drawnBack(head, given, el)
  const radius = s * lerp(0.026, 0.05, given.length) * lerp(0.9, 1.15, given.volume)
  const centre = head.at(180, el, 0.55 * radius)
  // Two directions across the knot, at right angles to the way it stands off the head.
  const across: Vec3 = [1, 0, 0]
  const up: Vec3 = [0, Math.cos(el * (Math.PI / 180)), Math.sin(el * (Math.PI / 180))]
  const strands = 11
  for (let k = 0; k < strands; k++) {
    const who = [...given.seed, 'bun', k]
    const color = varied(given.color, 0.12, ...who)
    const lock: Lock = { points: [], out: [], wide: [], thick: [], color, tip: varied(color, 0.08, ...who, 'tip') }
    const start = (360 * k) / strands
    // Each strand winds from the foot of the knot around it to its top.
    for (let i = 0; i <= 9; i++) {
      const t = i / 9
      const polar = lerp(112, 14, t) * (Math.PI / 180)
      const turn = (start + 250 * t) * (Math.PI / 180)
      const way = add(
        add(scaled(across, Math.sin(polar) * Math.cos(turn)), scaled(up, Math.sin(polar) * Math.sin(turn))),
        scaled(at, Math.cos(polar)),
      )
      lock.points.push(add(centre, scaled(way, radius)))
      lock.out.push(way)
      lock.wide.push(radius * 0.75 * (0.4 + 0.6 * hump(t, 0.2, 0.6)))
      lock.thick.push(radius * 0.1 * hump(t, 0.2, 0.6))
    }
    locks.push(lock)
  }
  return { ...hairdo, locks, balls: [{ centre, radius: 0.97 * radius }] }
}

const ponytail: Styler = (head, given) => {
  const s = head.size
  const el = 26
  const { hairdo, locks, at } = drawnBack(head, given, el)
  const { levels } = head
  const hem = lerp(levels.neck - 0.02, levels.chest - 0.22, given.length)
  const thick = s * lerp(0.013, 0.024, given.volume)
  const tie = head.at(180, el, 0.5 * thick)
  // The middle of the tail: it stands off the head at the tie, then hangs, clear of the neck and the back.
  const spine: Lock = { points: [], out: [], wide: [], thick: [], color: given.color, tip: given.color }
  for (const [off, drop] of [
    [0, 0],
    [0.7, 0.1],
    [1.15, 0.6],
    [1.3, 1.5],
  ] as const) {
    spine.points.push(add(add(tie, scaled(at, off * thick)), [0, -drop * thick, 0]))
    spine.out.push(at)
  }
  // Below the tie it swings in towards the neck as far as the body lets it.
  const out = (y: number) => lerp(1, 0.55, smooth((tie[1] - y) / (0.3 * s)))
  const fall = { below: () => 0, until: hem, step: 0.022 * s, around: (az: number) => az, out, on: head.worn }
  hang(head, spine, { ...fall, clear: 1.05 * thick }, 0)
  const last = spine.points.length - 1
  const strands = 8
  for (let k = 0; k < strands; k++) {
    const who = [...given.seed, 'tail', k]
    const color = varied(given.color, 0.12, ...who)
    const lock: Lock = { points: [], out: [], wide: [], thick: [], color, tip: varied(color, 0.1, ...who, 'tip') }
    const turn = (2 * Math.PI * (k + 0.3 * chance(...who, 'turn'))) / strands
    const ends = last - Math.round(2 * chance(...who, 'end'))
    for (let i = 0; i <= ends; i++) {
      const t = i / last
      const along = unit(sub(spine.points[Math.min(last, i + 1)]!, spine.points[Math.max(0, i - 1)]!))
      const across = unit(cross(along, spine.out[i]!))
      const up = unit(cross(across, along))
      // Thin at the tie, full below it, and running out towards the end.
      const full = thick * (0.45 + 0.75 * smooth(t / 0.18)) * lerp(1, 0.3, smooth((t - 0.55) / 0.45))
      // The strands wind a little around the tail, which also sways from side to side.
      const wound = turn + 1.6 * t
      const way = add(scaled(across, Math.cos(wound)), scaled(up, Math.sin(wound)))
      const sway = scaled(across, 0.5 * thick * Math.sin(5 * t) * smooth(t / 0.3))
      lock.points.push(add(add(spine.points[i]!, sway), scaled(way, 0.8 * full)))
      lock.out.push(way)
      lock.wide.push(((2 * Math.PI * full) / strands) * 1.3)
      lock.thick.push(0.5 * full)
    }
    locks.push(lock)
  }
  return { ...hairdo, locks, balls: [{ centre: tie, radius: 0.75 * thick }] }
}

const curls: Styler = (head, given) => {
  const s = head.size
  const top = s * lerp(0.008, 0.024, given.length) * lerp(0.7, 1.3, given.volume)
  const size = s * lerp(0.0165, 0.023, given.length)
  const base = (down: number) => top * Math.min(1, (1 - down) * 5 + 0.3)
  // Curved ridges overlap across the closed layer, with tips turning back toward their roots.
  const around = head.skull(0, 60)
  const rows = (0.92 * size) / around / RAD
  const roots = rootsOf(head, { rows, apart: 0.98 * size, margin: -3, seed: [...given.seed, 'curl'] })
  // A row of them stands on the hairline, so the layer does not show as a band under the lowest curls.
  for (let az = -180; az < 180;) {
    const el = head.hairline(az) + 1
    roots.push(direction(az, el))
    az += (0.9 * size) / (around * Math.max(0.35, Math.cos(el * RAD))) / RAD
  }
  const locks = roots.map((root, k) => {
    const { az, el } = anglesOf(root)
    const who = [...given.seed, 'curl', k]
    const radius = size * lerp(0.8, 1.15, chance(...who, 'size'))
    const centre = head.at(az, el, base(downOf(head, az, el)) + 0.25 * radius)
    const across = unit(cross(Math.abs(root[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], root))
    const along = unit(cross(root, across))
    const color = varied(given.color, 0.1, ...who)
    const lock: Lock = { points: [], out: [], wide: [], thick: [], color, tip: varied(color, 0.07, ...who, 'tip') }
    const phase = 2 * Math.PI * chance(...who, 'phase')
    for (let i = 0; i <= 8; i++) {
      const t = i / 8
      const turn = phase + 1.55 * Math.PI * t
      const reach = radius * (0.25 + 0.5 * smooth(t / 0.25))
      lock.points.push(
        add(
          centre,
          add(
            scaled(across, reach * Math.cos(turn)),
            add(scaled(along, reach * Math.sin(turn)), scaled(root, radius * (0.15 + 0.2 * Math.sin(Math.PI * t)))),
          ),
        ),
      )
      lock.out.push(root)
      lock.wide.push(radius * (0.75 + 0.45 * Math.sin(Math.PI * t)))
      lock.thick.push(radius * 0.25)
    }
    return lock
  })
  return { lift: (_, down) => base(down), hollow: () => 0.15, fade: 0.1, scalp: 0, roughness: 0.8, locks }
}

export const STYLES: Record<Exclude<HairStyle, 'bald'>, Styler> = {
  buzz,
  crop,
  side,
  bob,
  long,
  bun,
  ponytail,
  curls,
}
