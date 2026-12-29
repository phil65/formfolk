/** Each kind of form as vertices. */
import { rgb } from '../figure/colors.js'
import { add, cross, length, scaled, sub, turned, unit } from '../figure/math.js'
import type { ShapeName } from '../model/names.js'
import type { Vec3 } from '../figure/types.js'
import { boxOn } from './box.js'
import { Bones, type Frame, lengthsOf, onOfBase, placed, turnBy } from './joints.js'
import { lineOn, ROUND } from './line.js'
import { ball, type Cut, disc, type Hang, loft, onRing, patch, type Ring, strip } from './mesh.js'
import { Head, Trunk, wayTo } from './surfaces.js'
import { around, clamp, lerp, pointsOf, smooth, valueAt } from './tools.js'
import type {
  BallForm,
  BoxForm,
  CapForm,
  ClothForm,
  Curve,
  Draft,
  FlatForm,
  Form,
  LineForm,
  Move,
  RingsForm,
  TubeForm,
} from './types.js'

const NONE: Vec3 = [0, 0, 0]
const WHOLE: Vec3 = [1, 1, 1]

export interface Body {
  bones: Bones
  trunk?: Trunk
}
/** The joints, the head and the trunk of a draft: what its forms are laid on. */
export function bodyOf(draft: Draft): Body {
  const lengths = lengthsOf(draft)
  const head = new Head(draft.head, draft.height)
  const [x, y] = draft.face?.eyes?.at ?? [0.3, 0.05]
  const bones = new Bones(lengths, head, head.face(x, y), draft.bones?.places)
  return { bones, ...(draft.trunk && { trunk: new Trunk(draft.trunk, lengths) }) }
}

function ringsOn(cut: Cut, form: RingsForm, frame: Frame, hang: (at: Vec3) => Hang): void {
  const rings = form.rings.map(({ at, wide, deep, tip = 0 }): Ring => {
    const [c, s] = around(tip / 360)
    return {
      at: placed(frame, at),
      u: turned(frame.turn, [wide / 2, 0, 0]),
      v: turned(frame.turn, [0, (s * deep) / 2, (c * deep) / 2]),
      square: form.square ?? 0,
    }
  })
  loft(cut, rings, { color: rgb(form.color), hang, segments: form.sides ?? 20 })
}

/** A ball or a box in its own axes. */
function solidOn(cut: Cut, form: BallForm | BoxForm, frame: Frame, hang: (at: Vec3) => Hang): void {
  const own = turnBy(form.turn ?? NONE)
  const middle = placed(frame, form.at ?? NONE)
  const [x, y, z] = scaled(form.size, 0.5)
  const way = (axis: Vec3) => turned(frame.turn, turned(own, axis))
  if (form.kind === 'box') {
    const { top = [form.size[0], form.size[2]], round = 0, steps = 8 } = form
    /** From `size` at its lower end to `top` at its upper one. */
    const tapered = (at: Vec3): Vec3 => {
      const share = (at[1] / y + 1) / 2
      return [at[0] * lerp(1, top[0] / (2 * x), share), at[1], at[2] * lerp(1, top[1] / (2 * z), share)]
    }
    boxOn(cut, [x, y, z], round, (at) => add(middle, way(form.top ? tapered(at) : at)), rgb(form.color), hang, steps)
    return
  }
  ball(cut, middle, [way([x, 0, 0]), way([0, 0, z]), way([0, y, 0])], rgb(form.color), hang, form.sides ?? 14)
}

/** Shares of a limb of two bones where it gets a ring; with more bones each has as many. */
const ALONG = [0.08, 0.2, 0.32, 0.4, 0.45, 0.5, 0.55, 0.6, 0.68, 0.8, 0.92]

/** Where a tube over so many joints gets rings between its two ends. */
export function betweenOf(joints: number, from: number, to: number): number[] {
  const last = joints - 1
  const inner = [...Array(Math.max(1, last - 1)).keys()].flatMap((n) =>
    ALONG.map((t) => (last === 1 ? t : (n + t * 2) / last)),
  )
  return [...new Set(inner)].filter((t) => t > from + 0.02 && t < to - 0.02).sort((a, b) => a - b)
}

/** Everything of a ring follows its middle: a limb bends as a whole. */
function tubeOn(cut: Cut, form: TubeForm, { bones }: Body): void {
  const { joints, thick, from = 0, to = 1 } = form
  const places = joints.map((name) => bones.at(name))
  const last = joints.length - 1
  const ways = places.slice(1).map((place, i) => unit(sub(place, places[i]!)))
  const at = (t: number): Vec3 => {
    const bone = Math.min(last - 1, Math.floor(t * last))
    return add(places[bone]!, scaled(sub(places[bone + 1]!, places[bone]!), t * last - bone))
  }
  const wayAt = (t: number): Vec3 => {
    const near = Math.round(t * last)
    const bend = near > 0 && near < last && Math.abs(t * last - near) < 1e-6
    const both = bend ? add(ways[near - 1]!, ways[near]!) : NONE
    // Where a tube turns right back there is no way in the middle.
    return length(both) > 1e-3 ? unit(both) : ways[clamp(Math.floor(t * last), 0, last - 1)]!
  }
  const ring = (t: number, place = at(t), share = 1): Ring => {
    const way = wayAt(t)
    const beside = unit(cross(Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], way))
    const radius = (share * valueAt(thick, t)) / 2
    return { at: place, u: scaled(beside, radius), v: scaled(cross(way, beside), radius) }
  }
  /** A round end, from its tip to where the limb is full, or back. */
  const end = (t: number, sign: number) =>
    ROUND.map((share) => {
      const [c, s] = around(share * 0.5)
      return ring(t, add(at(t), scaled(wayAt(t), (sign * c * valueAt(thick, t)) / 2)), s)
    })
  const between = betweenOf(joints.length, from, to)
  const first = from === 0 ? end(0, -1) : []
  const tail = form.round ? end(to, 1).toReversed() : []
  const rows = [...first.map(() => 0), from, ...between, to, ...tail.map(() => to)]
  const hangs = rows.map((t): Hang => {
    // Around each joint in the middle it goes over from one bone to the next.
    const bone = clamp(Math.round(t * last), 1, Math.max(1, last - 1))
    if (last === 1) return bones.joints(joints[0]!)
    const share = smooth(t * last, bone - 0.2, bone + 0.2)
    return [...bones.joints(joints[bone - 1]!, 1 - share), ...bones.joints(joints[bone]!, share)]
  })
  const rings = [...first, ...[from, ...between, to].map((t) => ring(t)), ...tail]
  loft(cut, rings, { color: rgb(form.color), hang: (_, r) => hangs[r]!, segments: form.sides ?? 16 })
}

/** Shares from the shoulders down, closer together where the trunk is round. */
export const FALL = [0, 0.03, 0.07, 0.14, 0.24, 0.36, 0.48, 0.6, 0.72, 0.84, 0.93, 1]
const EVEN = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1]

function clothOn(cut: Cut, form: ClothForm, { bones, trunk }: Body, hang: (at: Vec3) => Hang): void {
  const { from, to, out, gap = 0, closed } = form
  const { height, hip } = bones.sizes
  const color = rgb(form.color)
  if (closed) {
    const falls = FALL.map((t) => lerp(Math.max(from, trunk!.top), to, t)).filter((y) => y < from - 0.005)
    const rings = [from, ...falls].map((y) => trunk!.ring(y, valueAt(out, y)))
    loft(cut, rings, { color, hang, segments: 28 })
    return
  }
  const shares = from > trunk!.top - 0.01 * height ? FALL : from - to < 0.03 * height ? [0, 1] : EVEN
  const rows = shares.map((t) => lerp(from, to, t))
  const columns = 36
  const place = (u: number, v: number, over: number): Vec3 => {
    const at = v * (rows.length - 1)
    const r = Math.min(rows.length - 2, Math.floor(at))
    const y = lerp(rows[r]!, rows[r + 1]!, at - r)
    // From the front edge on their right around the back to the one on their left; closed ones meet behind.
    const open = (0.5 * gap * (0.55 + 0.45 * v)) / 360
    const share = (gap === 0 ? -0.25 : 0.25 + open) + ((u + 1) / 2) * (1 - 2 * open)
    // Below the hips cloth does not close with the trunk but hangs as wide as the hips are.
    return onRing({ ...trunk!.ring(Math.max(y, hip), valueAt(out, y) + over), at: [0, y, 0] }, share)
  }
  const flat = strip(columns, rows.length - 1)
  const even = flat.points.map(([, v], i) => [-1 + (2 * (i % (columns + 1))) / columns, v] as const)
  // `u` runs counter-clockwise seen from above: seen from outside that is to the left.
  patch(cut, { ...flat, points: even }, (u, v, over) => place(-u, v, over), {
    ...{ color, hang, over: 0, down: -0.012 * height },
  })
}

type Corner = readonly [number, number]
/** Four corners as they go round for who stands before them: only then a flat piece looks out. */
function clockwise(corners: readonly Corner[]): readonly [Corner, Corner, Corner, Corner] {
  const [a, b, c, d] = corners as [Corner, Corner, Corner, Corner]
  const area = [a, b, c, d].reduce((sum, [x, y], i, all) => {
    const [nx, ny] = all[(i + 1) % 4]!
    return sum + x * ny - nx * y
  }, 0)
  return area > 0 ? [a, d, c, b] : [a, b, c, d]
}

function flatOn(cut: Cut, form: FlatForm, { bones, trunk }: Body, hang: (at: Vec3) => Hang): void {
  const { corners, at = [0, 0], size = [0, 0], out = 0, moves = {} } = form
  const face = form.lies === 'face'
  const over = form.over ?? (face ? 0.008 : 0.004)
  /** The middle of it: what a face shape turns and scales it about. */
  const middle = corners
    ? ([0, 1].map((a) => corners.reduce((sum, corner) => sum + corner[a]! / 4, 0)) as [number, number])
    : at
  const flat = corners ? strip(8, 6) : disc(18, 2)
  const quad = corners && clockwise(corners)
  const points = flat.points.map(([u, v]): readonly [number, number] => {
    if (!quad) return [at[0] + (u * size[0]) / 2, at[1] + (v * size[1]) / 2]
    const [a, b, c, d] = quad
    const t = (u + 1) / 2
    return [lerp(lerp(a[0], b[0], t), lerp(d[0], c[0], t), v), lerp(lerp(a[1], b[1], t), lerp(d[1], c[1], t), v)]
  })
  const place = (x: number, y: number, high: number, shape?: ShapeName): Vec3 => {
    const move: Move = (shape && moves[shape]) ?? {}
    const { by = NONE, size: wider = WHOLE, turn = NONE } = move
    const [dx, dy] = turned(turnBy([0, 0, turn[2]]), [(x - middle[0]) * wider[0], (y - middle[1]) * wider[1], 0])
    const [px, py] = [middle[0] + dx + by[0], middle[1] + dy + by[1]]
    return face ? bones.head.face(px, py, high + by[2]) : trunk!.front(px, py, valueAt(out, py) + high + by[2])
  }
  patch(cut, { ...flat, points }, place, {
    ...{ color: rgb(form.color), hang, over, ...(!face && { down: -over }) },
    shapes: Object.keys(moves) as ShapeName[],
  })
}

/** How thick hair is, by degrees and height: between two rows it goes slowly from one to the other. */
function thickAt(thick: CapForm['thick'], turn: number, high: number): number {
  if (typeof thick === 'number') return thick
  // Only the rows around that height are asked: each is a curve.
  const next = thick.findIndex(([at]) => at >= high)
  const rows = next <= 0 ? [thick.at(next)!] : [thick[next - 1]!, thick[next]!]
  const eased = rows.map(([at, curve]) => [at, onBothSides(curve, turn)] as const)
  return valueAt({ eased }, high)
}
const onBothSides = (curve: Curve, turn: number) => valueAt(curve, pointsOf(curve)[0]![0] < 0 ? turn : Math.abs(turn))

function capOn(cut: Cut, form: CapForm, { bones: { head } }: Body, hang: (at: Vec3) => Hang): void {
  const { middle, half } = head
  const columns = 88
  const flat = strip(columns, 14)
  // Around the head from its back over the left, the front and the right: the seam is behind.
  const points = flat.points.map(([, v], i) => [0.5 - (i % (columns + 1)) / columns, v] as const)
  patch(
    cut,
    { ...flat, points },
    (u, v, over) => {
      const turn = -360 * u
      const low = onBothSides(form.line, turn)
      const y = Math.max(low, 1 - (1 - low) * v * v)
      const held = form.hangs === undefined ? y : Math.max(y, form.hangs)
      const way = wayTo(turn, clamp(held, -0.98, 1))
      const thick = over < 0 ? 0.004 : thickAt(form.thick, turn, y)
      const at = add(head.at(way), scaled(head.out(way), thick * half))
      if (held === y) return at
      // What hangs goes in towards the neck below the chin: past the shoulders, not through the arms.
      const near = 1 - 0.53 * smooth(-y, 0.75, 1.3) - (over < 0 ? 0.08 : 0)
      return [at[0] * near, middle + (y + 0.02) * half, at[2] * lerp(near, 1, 0.6)]
    },
    { color: rgb(form.color), hang, over: 1, down: -1 },
  )
}

/** Slides, scales and turns what was drawn since `first`, for each face shape that moves it. */
function movesOn(cut: Cut, first: number, about: Frame, moves: Partial<Record<ShapeName, Move>>): void {
  const back = [-about.turn[0], -about.turn[1], -about.turn[2], about.turn[3]] as const
  for (const [shape, { by = NONE, size = WHOLE, turn = NONE }] of Object.entries(moves)) {
    const own = turnBy(turn)
    for (let v = first; v < cut.count; v++) {
      const [x, y, z] = turned(back, sub(cut.at(v), about.at))
      const to = add(turned(own, [x * size[0], y * size[1], z * size[2]]), by)
      cut.moves(v, shape as ShapeName, placed(about, to))
    }
  }
}

const onOf = (form: Exclude<Form, TubeForm | LineForm>) => {
  if (form.on !== undefined) return form.on
  if (form.kind === 'cap' || (form.kind === 'flat' && form.lies === 'face')) return 'head'
  if (form.kind === 'cloth') return form.closed ? 'trunk' : form.gap ? 'tail' : 'cloth'
  return form.kind === 'flat' ? 'trunk' : onOfBase(form.base)
}

export function formOn(cut: Cut, form: Form, body: Body): void {
  const { bones } = body
  const first = cut.count
  const frame = bones.frame('base' in form ? form.base : undefined)
  if (form.kind === 'tube') tubeOn(cut, form, body)
  else if (form.kind === 'line') lineOn(cut, form, bones)
  else {
    const hang = bones.hang(onOf(form), frame)
    if (form.kind === 'rings') ringsOn(cut, form, frame, hang)
    else if (form.kind === 'cloth') clothOn(cut, form, body, hang)
    else if (form.kind === 'cap') capOn(cut, form, body, hang)
    // A flat piece stays on what it lies on when it moves: it does that itself.
    else if (form.kind === 'flat') return flatOn(cut, form, body, hang)
    else solidOn(cut, form, frame, hang)
  }
  if (!form.moves) return
  const middle = 'at' in form && form.at ? placed(frame, form.at) : middleOf(cut, first)
  movesOn(cut, first, { ...frame, at: middle }, form.moves)
}

function middleOf(cut: Cut, first: number): Vec3 {
  const all = Array.from({ length: cut.count - first }, (_, i) => cut.at(first + i))
  const [low, high] = [Math.min, Math.max].map((end) =>
    [0, 1, 2].map((a) => all.reduce((far, at) => end(far, at[a]!), all[0]![a]!)),
  ) as [number[], number[]]
  return [0, 1, 2].map((a) => (low[a]! + high[a]!) / 2) as unknown as Vec3
}
