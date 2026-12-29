/**
 * The face as flat pieces: eyes with lids, brows, a nose and a mouth. Each piece is a function from its own two directions
 * to a place in the face, once at rest and once for each face shape that moves it.
 */
import { rgb } from '../figure/colors.js'
import { add, scaled } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import type { ShapeName } from '../model/names.js'
import { Cut, disc, type Flat, type Hang, loft, patch, type Ring, strip } from './mesh.js'
import type { Head } from './surfaces.js'
import { clamp, lerp, smooth } from './tools.js'
import type { FaceDraft } from './types.js'

type Side = 'l' | 'r'
const SIDES: readonly Side[] = ['l', 'r']
/** The person's left is +x. */
const signOf = (side: Side) => (side === 'l' ? 1 : -1)
/** What each shape changes in some numbers that say how a piece looks. */
type Changes<State> = Partial<Record<ShapeName, Partial<State>>>
const changed = <State extends object>(rest: State, changes: Changes<State>, shape?: ShapeName): State => ({
  ...rest,
  ...Object.fromEntries(
    Object.entries((shape && changes[shape]) ?? {}).map(([key, by]) => [
      key,
      (rest as Record<string, number>)[key]! + (by as number),
    ]),
  ),
})
const namesOf = (changes: object) => Object.keys(changes) as ShapeName[]

type Eyes = NonNullable<FaceDraft['eyes']>
/** A round piece of radius 1, or a square one as wide. */
const plate = (square: boolean | undefined, segments: number): Flat => {
  if (!square) return disc(segments, 1)
  const { points, ...rest } = strip(1, 1)
  return { ...rest, points: points.map(([u, v]) => [u, 1 - 2 * v] as const) }
}
const PUPIL = '#15120f'

/** A place on the plane an eye lies in: it is flat, so that a pupil can slide over it. */
function planeOf(head: Head, eye: Eyes, sign: number): (x: number, y: number, over: number) => Vec3 {
  const { half } = head
  const { at, out, across, up } = head.plane(sign * eye.at[0], eye.at[1])
  const turn = sign * (eye.tilt ?? 0)
  return (x, y, over) =>
    add(at, add(scaled(across, x * half), add(scaled(up, (y + turn * x) * half), scaled(out, over * half))))
}

/** How far the lids are down and up, as shares of the eye, at its inner and its outer corner; and the eye's size. */
interface Lids {
  inner: number
  outer: number
  low: number
  size: number
}

const lidChanges = (side: Side): Changes<Lids> => ({
  [`eyes_closed_${side}`]: { inner: 0.83, outer: 0.83 },
  [`lid_tightener_${side}`]: { inner: 0.17, outer: 0.17, low: 0.13 },
  [`cheek_raiser_${side}`]: { low: 0.22 },
  [`eyes_look_down_${side}`]: { inner: 0.2, outer: 0.2 },
  [`eyes_look_up_${side}`]: { inner: -0.06, outer: -0.06 },
  [`upper_lid_raiser_${side}`]: { inner: -0.15, outer: -0.15, size: 0.14 },
  [`brow_lowerer_${side}`]: { inner: 0.34, outer: 0.02 },
  [`inner_brow_raiser_${side}`]: { inner: -0.05, outer: 0.24 },
  [`outer_brow_raiser_${side}`]: { outer: -0.24 },
  [`nose_wrinkler_${side}`]: { low: 0.16 },
})

/** How flat an eye without lids gets, as shares of its height. Together they stay above -1: it never turns inside out. */
const flatChanges = (side: Side): Changes<{ tall: number }> => ({
  [`eyes_closed_${side}`]: { tall: -0.72 },
  [`lid_tightener_${side}`]: { tall: -0.12 },
  [`cheek_raiser_${side}`]: { tall: -0.1 },
  [`upper_lid_raiser_${side}`]: { tall: 0.2 },
  [`brow_lowerer_${side}`]: { tall: -0.1 },
  [`inner_brow_raiser_${side}`]: { tall: 0.08 },
  [`outer_brow_raiser_${side}`]: { tall: 0.08 },
  [`nose_wrinkler_${side}`]: { tall: -0.05 },
})

/** White, iris, pupil and a light, and the lids that come over them; or only a dot. */
function eyeOn(eyes: Cut, lids: Cut, lashes: Cut, head: Head, eye: Eyes, side: Side, hang: Hang): void {
  const sign = signOf(side)
  const plane = planeOf(head, eye, sign)
  const [half, high] = [eye.size[0] / 2, eye.size[1] / 2]
  const changes = lidChanges(side)
  const rest: Lids = { inner: 0.17, outer: 0.17, low: 0, size: 1 }
  /** The plate stands this far out: its rim must not sink into the head beside it. */
  const base = eye.white ? 0.028 : 0.012
  /** Without lids the eye itself closes: everything of it gets flat. */
  const flat = eye.lids ? {} : flatChanges(side)
  const tallOf = (shape?: ShapeName) => changed({ tall: 1 }, flat, shape).tall

  if (eye.white) {
    const raised = eye.lids ? ([`upper_lid_raiser_${side}`] as ShapeName[]) : namesOf(flat)
    patch(
      eyes,
      plate(eye.square, 24),
      (u, v, over, shape) => {
        const { size } = eye.lids ? changed(rest, changes, shape) : rest
        return plane(u * half * size, v * high * size * tallOf(shape), over)
      },
      { color: rgb(eye.white), hang, over: base, down: -0.05, side: rgb(eye.rim ?? eye.white), shapes: raised },
    )
  }
  // The pupil slides: the eye's own joint turns nothing here. A dot has no white to stay on and goes less far.
  const far = eye.white ? 0.42 : 0.3
  const slide: Changes<{ x: number; y: number }> = {
    [`eyes_look_left_${side}`]: { x: far * half },
    [`eyes_look_right_${side}`]: { x: -far * half },
    [`eyes_look_up_${side}`]: { y: 0.95 * far * high },
    [`eyes_look_down_${side}`]: { y: -0.95 * far * high },
  }
  // A square iris is as high as its eye allows, not only as wide.
  const iris = (eye.square ? 0.6 : 0.6595) * half
  const spot = 0.22 * Math.min(half, high)
  const pupil = rgb(eye.color ?? PUPIL)
  // Each a round piece: how wide and high, how far over the plate, its colour, and where from the middle of the eye.
  const layers = eye.white
    ? [
        ...(eye.iris ? [[iris, iris, 0.005, rgb(eye.iris), 0, 0] as const] : []),
        [0.62 * iris, 0.62 * iris, 0.009, pupil, 0, 0] as const,
        [0.22 * iris, 0.22 * iris, 0.013, rgb(eye.light ?? eye.white), 0.32 * iris, 0.36 * iris] as const,
      ]
    : [
        [half, high, 0, pupil, 0, 0] as const,
        ...(eye.light ? [[spot, spot, 0.004, rgb(eye.light), 0.36 * half, 0.42 * high] as const] : []),
      ]
  for (const [wide, tall, over, color, dx, dy] of layers) {
    patch(
      eyes,
      plate(eye.square, 18),
      (u, v, up, shape) => {
        const { x, y } = changed({ x: eye.white ? -sign * 0.06 * half : 0, y: 0 }, slide, shape)
        return plane(x + dx + u * wide, y + (dy + v * tall) * tallOf(shape), up)
      },
      { color, hang, over: base + over, shapes: [...namesOf(slide), ...namesOf(flat)] },
    )
  }
  if (!eye.lids) return

  const edge = 1.07
  /** The outline of the eye over or under a place across it, with a margin that covers the white. */
  const arc = (u: number, size: number) => (eye.square ? 1 : Math.sqrt(Math.max(0, 1 - u * u))) * high * edge * size
  const lineAt = (u: number, state: Lids): number => {
    // `u` goes to the person's left: that is the outer corner of the left eye only.
    const share = lerp(state.inner, state.outer, smooth((sign * u + 1) / 2))
    return lerp(arc(u, state.size), -arc(u, state.size), share)
  }
  const lidShapes = namesOf(changes)
  const color = rgb(eye.lids)
  const wide = (u: number, state: Lids) => u * half * edge * state.size
  patch(
    lids,
    strip(16, 1),
    (u, v, over, shape) => {
      const state = changed(rest, changes, shape)
      return plane(wide(u, state), lerp(arc(u, state.size), lineAt(u, state), v), over)
    },
    { color, hang, over: base + 0.018, shapes: lidShapes },
  )
  patch(
    lids,
    strip(16, 1),
    (u, v, over, shape) => {
      const state = changed(rest, changes, shape)
      return plane(wide(u, state), -arc(u, state.size) * lerp(1 - 2 * state.low, 1, v), over)
    },
    { color, hang, over: base + 0.016, shapes: lidShapes },
  )
  if (!eye.lash) return
  patch(
    lashes,
    strip(16, 1),
    (u, v, over, shape) => {
      const state = changed(rest, changes, shape)
      return plane(wide(u, state) * 1.02, lineAt(u, state) + lerp(0.02, -0.02, v), over)
    },
    { color: rgb(eye.lash), hang, over: base + 0.023, shapes: lidShapes },
  )
}

function browOn(cut: Cut, head: Head, brow: NonNullable<FaceDraft['brows']>, side: Side, hang: Hang): void {
  const sign = signOf(side)
  const rest = { inner: 0, outer: 0, inward: 0 }
  const changes: Changes<typeof rest> = {
    [`brow_lowerer_${side}`]: { inner: -0.13, outer: 0.02, inward: 0.03 },
    [`inner_brow_raiser_${side}`]: { inner: 0.13 },
    [`outer_brow_raiser_${side}`]: { outer: 0.13 },
    [`nose_wrinkler_${side}`]: { inner: -0.05 },
  }
  const [wide, thick] = [brow.size[0] / 2, brow.size[1] / 2]
  patch(
    cut,
    strip(10, 1),
    (u, v, over, shape) => {
      const { inner, outer, inward } = changed(rest, changes, shape)
      const share = (sign * u + 1) / 2
      const bow = (brow.square ? 0 : 0.045 * (1 - u * u)) + (brow.tilt ?? 0) * (share - 0.5)
      const half = brow.square
        ? thick
        : thick * (0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - u * u))) * (1.12 - 0.3 * share)
      const y = brow.at[1] + lerp(inner, outer, share) + bow + lerp(half, -half, v)
      return head.face(sign * (brow.at[0] - inward) + u * wide, y, over)
    },
    { color: rgb(brow.color), hang, over: 0.034, down: -0.01, shapes: namesOf(changes) },
  )
}

/** A drop: narrow between the eyes, round at its tip. */
export function noseOn(cut: Cut, head: Head, nose: NonNullable<FaceDraft['nose']>, hang: Hang): void {
  const first = cut.count
  const [wide, deep] = [(nose.wide / 2) * head.half, (nose.deep / 2) * head.half]
  const rings = Array.from({ length: 8 }, (_, i): Ring => {
    const t = clamp(i / 7, 0.02, 0.98)
    const round = t < 0.7 ? 0.3 + 0.7 * (t / 0.7) : Math.sqrt(Math.max(0, 1 - ((t - 0.7) / 0.3) ** 2))
    const [, y, z] = head.face(0, nose.y + nose.long * (0.5 - t))
    return {
      at: [0, y, z],
      u: [wide * round, 0, 0],
      v: [0, 0, deep * round * (0.35 + 0.65 * Math.min(1, t / 0.7))],
    }
  })
  loft(cut, rings, { color: rgb(nose.color), hang: () => hang, segments: 14 })
  for (const side of SIDES) {
    for (let v = first; v < cut.count; v++) {
      cut.moves(v, `nose_wrinkler_${side}`, add(cut.at(v), [0, 0.03 * head.half, 0]))
    }
  }
}

/** The mouth in numbers: they are added up for the shapes that move it. */
interface Mouth {
  /** Half of its breadth, how far each corner is out, and the whole to one side. */
  wide: number
  left: number
  right: number
  aside: number
  /** Height of the corners and of the middle. */
  cornerLeft: number
  cornerRight: number
  up: number
  /** How far the lower lip is down in the middle, and how thick the lips are. */
  open: number
  lip: number
}

const MOUTH: Changes<Mouth> = {
  jaw_drop: { open: 0.42, wide: -0.03 },
  lip_corner_puller_l: { cornerLeft: 0.13, left: 0.05, up: -0.025 },
  lip_corner_puller_r: { cornerRight: 0.13, right: 0.05, up: -0.025 },
  lip_corner_depressor_l: { cornerLeft: -0.11, up: 0.025 },
  lip_corner_depressor_r: { cornerRight: -0.11, up: 0.025 },
  lip_stretcher_l: { left: 0.07, open: 0.02 },
  lip_stretcher_r: { right: 0.07, open: 0.02 },
  lip_pucker_l: { left: -0.11, lip: 0.004 },
  lip_pucker_r: { right: -0.11, lip: 0.004 },
  lip_funneler_lb: { left: -0.05, open: 0.02 },
  lip_funneler_lt: { left: -0.05, open: 0.02 },
  lip_funneler_rb: { right: -0.05, open: 0.02 },
  lip_funneler_rt: { right: -0.05, open: 0.02 },
  lip_pressor_l: { left: -0.03, lip: -0.003 },
  lip_pressor_r: { right: -0.03, lip: -0.003 },
  lips_toward: { lip: -0.004, open: -0.01 },
  lower_lip_depressor_l: { open: 0.03 },
  lower_lip_depressor_r: { open: 0.03 },
  upper_lip_raiser_l: { up: 0.035, open: 0.035 },
  upper_lip_raiser_r: { up: 0.035, open: 0.035 },
  chin_raiser_b: { up: 0.04 },
  mouth_left: { aside: 0.1 },
  mouth_right: { aside: -0.1 },
}

function mouthOn(cut: Cut, head: Head, mouth: NonNullable<FaceDraft['mouth']>, hang: Hang): void {
  const rest: Mouth = {
    ...{ wide: mouth.wide / 2, left: 0, right: 0, aside: 0 },
    ...{ cornerLeft: 0.03, cornerRight: 0.03, up: 0, open: 0.006, lip: mouth.lips },
  }
  const shapes = namesOf(MOUTH)
  const { square } = mouth
  /**
   * `v` from the upper edge of the opening (0) to the lower (1); `out`: so many lips beyond it. `shut`: how far it is open at
   * rest, for what must not show then (teeth, tongue).
   */
  const place = (u: number, v: number, out: number, over: number, shape?: ShapeName, shut = 0): Vec3 => {
    const now = changed(rest, MOUTH, shape)
    const open = now.open - shut
    const x = u * (now.wide + (u > 0 ? now.left : now.right)) + now.aside
    // With corners: level in the middle half, then straight up or down to each end, and as open there.
    const bow = square ? Math.max(0, 2 * Math.abs(u) - 1) : u * u
    const line = lerp(now.up, u > 0 ? now.cornerLeft : now.cornerRight, bow)
    const round = square ? 1 : Math.sqrt(Math.max(0, 1 - bow))
    const lip = now.lip * out * (0.35 + 0.65 * round)
    // What is open bulges a little: between closed and open a point goes straight, and the head is round.
    const high = over + 0.05 * (now.open - rest.open)
    return head.face(
      x * (1 + 0.12 * out * now.lip),
      mouth.y + line + lip - v * (open * (square ? 1 - 0.5 * bow : 0.45 * round + 0.55 * (1 - bow)) + 2 * lip),
      high,
    )
  }
  patch(cut, strip(18, 4), (u, v, over, shape) => place(u, v, 1, over, shape), {
    ...{ color: rgb(mouth.color), hang, over: 0.02, down: -0.01, shapes },
  })
  patch(cut, strip(18, 4), (u, v, over, shape) => place(0.97 * u, v, 0, over, shape), {
    ...{ color: rgb(mouth.inside ?? mouth.color), hang, over: 0.026, shapes },
  })
  if (mouth.teeth) {
    patch(
      cut,
      strip(12, 1),
      (u, v, over, shape) => place((square ? 0.82 : 0.72) * u, 0.24 * v, 0, over, shape, rest.open),
      {
        ...{ color: rgb(mouth.teeth), hang, over: 0.031, shapes },
      },
    )
  }
  if (!mouth.tongue) return
  patch(
    cut,
    strip(10, 2),
    (u, v, over, shape) =>
      place((square ? 0.48 : 0.62) * u, 1 - 0.36 * (1 - v) * (square ? 1 : 1 - u * u), 0, over, shape, rest.open),
    { color: rgb(mouth.tongue), hang, over: 0.031, shapes },
  )
}

/** All pieces of the face but the nose, as the parts they are: a host gives eyes another material than cloth. */
export function faceOn(head: Head, { eyes: eye, brows: brow, mouth }: FaceDraft, hang: Hang): Cut[] {
  const eyes = new Cut('eyes', { kind: 'eye', roughness: 0.45 })
  const lids = new Cut('lids', { kind: 'skin', roughness: 0.85 })
  const lashes = new Cut('lashes', { kind: 'hair', roughness: 0.9 })
  const brows = new Cut('brows', { kind: 'hair', roughness: 0.9 })
  const lips = new Cut('mouth', { kind: 'skin', roughness: 0.8 })
  for (const side of SIDES) {
    if (eye) eyeOn(eyes, lids, lashes, head, eye, side, hang)
    if (brow) browOn(brows, head, brow, side, hang)
  }
  if (mouth) mouthOn(lips, head, mouth, hang)
  return [eyes, lids, lips, brows, lashes]
}
