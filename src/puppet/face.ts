/**
 * The face as flat pieces: eyes with lids, brows, cheeks and a mouth. Each piece is a function from its own two
 * directions to a place in the face, once at rest and once for each face shape that moves it.
 */
import { mix, rgb, type Rgb } from '../figure/colors.js'
import { add, cross, scaled, unit } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import type { ShapeName } from '../model/names.js'
import { USUAL } from '../person/shapes.js'
import type { Person } from '../person/types.js'
import { hairOf } from '../person/usual.js'
import { type Head, redOf, shadeOf } from './head.js'
import { Cut, disc, type Hang, lerp, patch, smooth, strip } from './mesh.js'
import { fieldOf, skinOf } from './sizes.js'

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

const TONES = {
  ...{ white: rgb('#fbf8f1'), pupil: rgb('#15120f'), lash: rgb('#2a1d18') },
  ...{ lips: rgb('#7c2430'), mouth: rgb('#3d1219'), teeth: rgb('#fbf8f1'), tongue: rgb('#d4676a') },
}

/** One eye, in halves of the head's height: its middle, its half-axes and how far its outer corner is up. */
interface Eye {
  x: number
  y: number
  wide: number
  tall: number
  tilt: number
}

export function eyesOf(person: Person): Eye {
  const field = fieldOf(person)
  const size = (1 + 0.5 * ((person.style?.eyes ?? 1) - 1)) * (1 + 0.07 * field('eyes', 'size'))
  const wide = 0.185 * size
  return {
    x: Math.max(wide + 0.02, 0.27 * (1 + 0.5 * (size - 1)) + 0.025 * field('eyes', 'apart')),
    ...{ y: 0.04, wide, tall: 0.225 * size, tilt: 0.05 * field('eyes', 'tilt') },
  }
}

/** The plane an eye lies in: it is flat, so that a pupil can slide over it. */
function planeOf(head: Head, eye: Eye, sign: number): (x: number, y: number, over: number) => Vec3 {
  const { tall } = head.sizes
  const way = head.way(sign * eye.x, eye.y)
  const out = unit(add(head.out(way), [0, 0, 0.2]))
  const across = unit(cross([0, 1, 0], out))
  const up = cross(out, across)
  const at = head.at(way)
  const turn = sign * eye.tilt
  return (x, y, over) =>
    add(at, add(scaled(across, x * tall), add(scaled(up, (y + turn * x) * tall), scaled(out, over * tall))))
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

/** White, iris, pupil and a light, and the lids that come over them. */
function eyeOn(eyes: Cut, lids: Cut, lashes: Cut, head: Head, person: Person, side: Side, hang: Hang): void {
  const eye = eyesOf(person)
  const sign = signOf(side)
  const plane = planeOf(head, eye, sign)
  const skin = skinOf(person)
  const changes = lidChanges(side)
  const rest: Lids = { inner: 0.17, outer: 0.17, low: 0, size: 1 }
  const round = disc(24, 1)
  /** The plate stands this far out: its rim must not sink into the head beside it. */
  const base = 0.028

  const raised = [`upper_lid_raiser_${side}`] as ShapeName[]
  patch(
    eyes,
    round,
    (u, v, over, shape) => {
      const { size } = changed(rest, changes, shape)
      return plane(u * eye.wide * size, v * eye.tall * size, over)
    },
    { color: TONES.white, hang, over: base, down: -0.05, side: shadeOf(skin, 0.2), shapes: raised },
  )
  // The pupil slides: the eye's own joint turns nothing here.
  const slide: Changes<{ x: number; y: number }> = {
    [`eyes_look_left_${side}`]: { x: 0.42 * eye.wide },
    [`eyes_look_right_${side}`]: { x: -0.42 * eye.wide },
    [`eyes_look_up_${side}`]: { y: 0.4 * eye.tall },
    [`eyes_look_down_${side}`]: { y: -0.4 * eye.tall },
  }
  const iris = 0.122 * (eye.wide / 0.185)
  const layers: [radius: number, over: number, color: Rgb, x: number, y: number][] = [
    [iris, 0.005, rgb(person.face?.eyes?.color ?? USUAL.eyes), 0, 0],
    [0.62 * iris, 0.009, TONES.pupil, 0, 0],
    [0.22 * iris, 0.013, TONES.white, 0.32 * iris, 0.36 * iris],
  ]
  for (const [radius, over, color, dx, dy] of layers) {
    patch(
      eyes,
      disc(18, 1),
      (u, v, high, shape) => {
        const { x, y } = changed({ x: -sign * 0.06 * eye.wide, y: 0 }, slide, shape)
        return plane(x + dx + u * radius, y + dy + v * radius, high)
      },
      { color, hang, over: base + over, shapes: namesOf(slide) },
    )
  }

  const edge = 1.07
  /** The outline of the eye over or under a place across it, with a margin that covers the white. */
  const arc = (u: number, size: number) => Math.sqrt(Math.max(0, 1 - u * u)) * eye.tall * edge * size
  const lineAt = (u: number, state: Lids): number => {
    // `u` goes to the person's left: that is the outer corner of the left eye only.
    const share = lerp(state.inner, state.outer, smooth((sign * u + 1) / 2))
    return lerp(arc(u, state.size), -arc(u, state.size), share)
  }
  const lidShapes = namesOf(changes)
  const color = shadeOf(skin, 0.12)
  const wide = (u: number, state: Lids) => u * eye.wide * edge * state.size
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
  patch(
    lashes,
    strip(16, 1),
    (u, v, over, shape) => {
      const state = changed(rest, changes, shape)
      return plane(wide(u, state) * 1.02, lineAt(u, state) + lerp(0.02, -0.02, v), over)
    },
    { color: TONES.lash, hang, over: base + 0.023, shapes: lidShapes },
  )
}

/** Where a brow is: its height at the inner and the outer end, and how near it comes to the other one. */
function browOn(cut: Cut, head: Head, person: Person, side: Side, hang: Hang): void {
  const field = fieldOf(person)
  const eye = eyesOf(person)
  const sign = signOf(side)
  const rest = { inner: 0, outer: 0, inward: 0 }
  const changes: Changes<typeof rest> = {
    [`brow_lowerer_${side}`]: { inner: -0.13, outer: 0.02, inward: 0.03 },
    [`inner_brow_raiser_${side}`]: { inner: 0.13 },
    [`outer_brow_raiser_${side}`]: { outer: 0.13 },
    [`nose_wrinkler_${side}`]: { inner: -0.05 },
  }
  const y = eye.y + 1.1 * eye.tall + 0.09 + 0.022 * field('brows', 'height')
  const thick = 0.034 * (1 + 0.22 * field('brows', 'thick'))
  const color = rgb(person.face?.brows?.color ?? hairOf(person).color ?? USUAL.hair.color)
  patch(
    cut,
    strip(10, 1),
    (u, v, over, shape) => {
      const { inner, outer, inward } = changed(rest, changes, shape)
      const share = (sign * u + 1) / 2
      const bow = 0.045 * (1 - u * u) + eye.tilt * 0.6 * (share - 0.5)
      const x = sign * (eye.x * 1.04 - inward) + u * 0.19
      const half = thick * (0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - u * u))) * (1.12 - 0.3 * share)
      return head.face(x, y + lerp(inner, outer, share) + bow + lerp(half, -half, v), over)
    },
    { color, hang, over: 0.034, down: -0.01, shapes: namesOf(changes) },
  )
}

function cheekOn(cut: Cut, head: Head, person: Person, side: Side, hang: Hang): void {
  const blush = person.skin?.blush ?? USUAL.skin.blush
  if (blush < 0.05) return
  const skin = skinOf(person)
  const changes: Changes<{ y: number }> = { [`cheek_raiser_${side}`]: { y: 0.05 } }
  patch(
    cut,
    disc(18, 2),
    (u, v, over, shape) =>
      head.face(signOf(side) * 0.56 + 0.13 * u, changed({ y: -0.33 }, changes, shape).y + 0.105 * v, over),
    { color: mix(skin, redOf(skin), 0.25 + 0.6 * blush), hang, over: 0.008, shapes: namesOf(changes) },
  )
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

function mouthOn(cut: Cut, head: Head, person: Person, hang: Hang): void {
  const field = fieldOf(person)
  const skin = skinOf(person)
  const y = -0.5 + 0.03 * field('jaw', 'height')
  const rest: Mouth = {
    ...{ wide: 0.27 * (1 + 0.09 * field('mouth', 'width')), left: 0, right: 0, aside: 0 },
    ...{ cornerLeft: 0.03, cornerRight: 0.03, up: 0, open: 0.006 },
    lip: 0.027 * (1 + 0.28 * field('mouth', 'full')),
  }
  const shapes = namesOf(MOUTH)
  /**
   * `v` from the upper edge of the opening (0) to the lower (1); `out`: so many lips beyond it. `shut`: how far it is open at
   * rest, for what must not show then (teeth, tongue).
   */
  const place = (u: number, v: number, out: number, over: number, shape?: ShapeName, shut = 0): Vec3 => {
    const now = changed(rest, MOUTH, shape)
    const open = now.open - shut
    const x = u * (now.wide + (u > 0 ? now.left : now.right)) + now.aside
    const bow = u * u
    const line = lerp(now.up, u > 0 ? now.cornerLeft : now.cornerRight, bow)
    const round = Math.sqrt(Math.max(0, 1 - bow))
    const lip = now.lip * out * (0.35 + 0.65 * round)
    // What is open bulges a little: between closed and open a point goes straight, and the head is round.
    const high = over + 0.05 * (now.open - rest.open)
    return head.face(
      x * (1 + 0.12 * out * now.lip),
      y + line + lip - v * (open * (0.45 * round + 0.55 * (1 - bow)) + 2 * lip),
      high,
    )
  }
  const said = person.face?.mouth?.color ? rgb(person.face.mouth.color) : mix(skin, TONES.lips, 0.85)
  // A mouth has to be read from across a stage: lips about as light as the skin get darker.
  const light = ([r, g, b]: Rgb) => 0.3 * r + 0.6 * g + 0.1 * b
  const lips = mix(said, TONES.mouth, 0.7 * (1 - smooth(Math.abs(light(said) - light(skin)), 20, 60)))
  patch(cut, strip(18, 4), (u, v, over, shape) => place(u, v, 1, over, shape), {
    ...{ color: lips, hang, over: 0.02, down: -0.01, shapes },
  })
  patch(cut, strip(18, 4), (u, v, over, shape) => place(0.97 * u, v, 0, over, shape), {
    ...{ color: TONES.mouth, hang, over: 0.026, shapes },
  })
  patch(cut, strip(12, 1), (u, v, over, shape) => place(0.72 * u, 0.24 * v, 0, over, shape, rest.open), {
    ...{ color: TONES.teeth, hang, over: 0.031, shapes },
  })
  patch(
    cut,
    strip(10, 2),
    (u, v, over, shape) => place(0.62 * u, 1 - 0.36 * (1 - v) * (1 - u * u), 0, over, shape, rest.open),
    {
      ...{ color: TONES.tongue, hang, over: 0.031, shapes },
    },
  )
}

/** All pieces of the face, as the parts they are: a host gives eyes another material than cloth. */
export function faceOn(head: Head, person: Person, hang: Hang): Cut[] {
  const eyes = new Cut('eyes', { kind: 'eye', roughness: 0.45 })
  const lids = new Cut('lids', { kind: 'skin', roughness: 0.85 })
  const lashes = new Cut('lashes', { kind: 'hair', roughness: 0.9 })
  const brows = new Cut('brows', { kind: 'hair', roughness: 0.9 })
  const mouth = new Cut('mouth', { kind: 'skin', roughness: 0.8 })
  for (const side of SIDES) {
    eyeOn(eyes, lids, lashes, head, person, side, hang)
    browOn(brows, head, person, side, hang)
    cheekOn(lids, head, person, side, hang)
  }
  mouthOn(mouth, head, person, hang)
  return [eyes, lids, mouth, brows, lashes]
}
