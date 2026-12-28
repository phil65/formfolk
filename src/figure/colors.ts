import { type GroupName, LIMBS } from '../model/names.js'
import type { ModelData, ModelPart } from '../model/read.js'
import { USUAL } from '../person/shapes.js'
import type { Color, Person } from '../person/types.js'

export type Rgb = readonly [number, number, number]

/** `#rrggbb` as three bytes. */
export function rgb(color: Color): Rgb {
  const n = Number.parseInt(color.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** From `a` to `b` by a share from 0 to 1. */
export const mix = (a: Rgb, b: Rgb, share: number): Rgb => [
  a[0] + (b[0] - a[0]) * share,
  a[1] + (b[1] - a[1]) * share,
  a[2] + (b[2] - a[2]) * share,
]

/** The same colour for every vertex. */
export function filled(count: number, color: Rgb): Uint8Array {
  const out = new Uint8Array(count * 3)
  for (let v = 0; v < count; v++) out.set(color.map(Math.round), v * 3)
  return out
}

/** Paints the vertices of a mask towards a colour, by the mask's value times `share`. */
export function paint(colors: Uint8Array, mask: ArrayLike<number>, color: Rgb, share = 1): void {
  for (let v = 0; v < colors.length / 3; v++) {
    const amount = mask[v]! * share
    if (amount <= 0) continue
    for (let a = 0; a < 3; a++)
      colors[v * 3 + a] = Math.round(colors[v * 3 + a]! + (color[a]! - colors[v * 3 + a]!) * amount)
  }
}

/** A mask of 0 and 1 with soft edges: each pass takes the mean of a vertex and its neighbours. */
export function soft(mask: ArrayLike<number>, index: ArrayLike<number>, passes: number): Float32Array {
  let now = Float32Array.from(mask)
  for (let pass = 0; pass < passes; pass++) {
    const sum = Float32Array.from(now)
    const count = new Float32Array(now.length).fill(1)
    for (let t = 0; t < index.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const a = index[t + k]!
        const b = index[t + ((k + 1) % 3)]!
        sum[a]! += now[b]!
        sum[b]! += now[a]!
        count[a]! += 1
        count[b]! += 1
      }
    }
    for (let v = 0; v < now.length; v++) sum[v]! /= count[v]!
    now = sum
  }
  return now
}

const TONES = {
  lips: rgb('#a9505a'),
  blush: rgb('#d0605c'),
  shade: rgb('#7a4a44'),
  mouth: rgb('#4e2226'),
  sclera: rgb('#f4f0ea'),
  corner: rgb('#d9b4a8'),
  pupil: rgb('#0c0b0d'),
  light: rgb('#ffffff'),
  teeth: rgb('#efe9dd'),
  gums: rgb('#c4686e'),
  tongue: rgb('#c7636b'),
}

const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x))

/**
 * The eyes: white that turns a little red towards the corners, an iris that is lighter around the pupil and has a
 * dark rim, the pupil, a shade under the upper lid and a small light in each eye, which makes them look at something.
 */
function eyeColors(positions: Float32Array, index: Uint32Array, group: (name: GroupName) => Uint8Array, iris: Rgb) {
  const count = positions.length / 3
  const colors = filled(count, TONES.sclera)
  const irises = group('irises')
  const pupils = group('pupils')
  const edge = soft(irises, index, 1)
  for (const side of [-1, 1]) {
    const mine = (v: number) => Math.sign(positions[v * 3]!) === side
    // The middle of this eye's pupil, and how wide its iris is.
    const middle = [0, 0, 0]
    let found = 0
    for (let v = 0; v < count; v++) {
      if (!pupils[v] || !mine(v)) continue
      for (let a = 0; a < 3; a++) middle[a]! += positions[v * 3 + a]!
      found++
    }
    if (!found) continue
    for (let a = 0; a < 3; a++) middle[a]! /= found
    let radius = 0
    for (let v = 0; v < count; v++) {
      if (irises[v] && mine(v)) radius = Math.max(radius, Math.abs(positions[v * 3]! - middle[0]!))
    }
    for (let v = 0; v < count; v++) {
      if (!mine(v)) continue
      const x = (positions[v * 3]! - middle[0]!) / radius
      const y = (positions[v * 3 + 1]! - middle[1]!) / radius
      const far = Math.hypot(x, y)
      let color: Rgb = mix(TONES.sclera, TONES.corner, 0.55 * clamp((far - 1.3) / 1.2, 0, 1))
      if (irises[v]) {
        const lit = mix(iris, TONES.light, 0.22 * clamp(1 - Math.abs(far - 0.5) / 0.3, 0, 1))
        color = mix(lit, TONES.pupil, clamp(1.5 * (1 - edge[v]!), 0, 0.85))
      }
      if (pupils[v]) color = TONES.pupil
      // The lid's shadow on the upper part of the ball.
      color = mix(color, TONES.pupil, 0.3 * clamp((y - 0.35) / 0.9, 0, 1))
      // A light up and to one side, the same in both eyes.
      if (Math.hypot(x + 0.38, y - 0.36) < 0.2 && positions[v * 3 + 2]! > middle[2]! - 0.4 * radius) color = TONES.light
      colors.set(color.map(Math.round), v * 3)
    }
  }
  return colors
}

/** The skin: its colour, redder where blood is near (cheeks, nose, ears, hands), darker around the eyes, the lips. */
function skinColors(model: ModelData, part: ModelPart, index: Uint32Array, person: Person): Uint8Array {
  const group = (name: GroupName) => model.groups.get(name)!.subarray(part.start, part.start + part.count)
  const skin = rgb(person.skin?.color ?? USUAL.skin.color)
  const colors = filled(part.count, skin)
  const blush = clamp(person.skin?.blush ?? USUAL.skin.blush, 0, 1)
  // Blood shows less through dark skin: there the red stays nearer to the skin's own colour.
  const red = mix(skin, TONES.blush, 0.28 + 0.34 * ((skin[0] + skin[1] + skin[2]) / 765))
  const both = (a: GroupName, b: GroupName) => Float32Array.from(group(a), (x, v) => x + group(b)[v]!)
  paint(colors, soft(both('left_cheek_region', 'right_cheek_region'), index, 8), red, 0.7 * blush)
  paint(colors, soft(group('ears'), index, 2), red, 0.15 + 0.3 * blush)
  paint(colors, soft(group('nose_region'), index, 4), red, 0.06 + 0.2 * blush)
  const hands = [LIMBS.indexOf('hand_left'), LIMBS.indexOf('hand_right')]
  const limb = model.limb.subarray(part.start, part.start + part.count)
  paint(
    colors,
    soft(
      Float32Array.from(limb, (l) => Number(hands.includes(l))),
      index,
      3,
    ),
    red,
    0.1 + 0.1 * blush,
  )
  // Around the eyes the skin is thin and lies in shade: a little darker, so the eyes sit in the face.
  const orbits = both('left_orbital_region', 'right_orbital_region')
  paint(colors, soft(orbits, index, 3), mix(skin, TONES.shade, 0.5), 0.22)
  paint(colors, soft(group('eye_sockets'), index, 1), mix(skin, TONES.shade, 0.6), 0.45)
  const lips = both('upper_lip', 'lower_lip')
  const lipColor = person.face?.mouth?.color ? rgb(person.face.mouth.color) : mix(skin, TONES.lips, 0.6)
  paint(colors, soft(lips, index, 1), lipColor, 1)
  paint(colors, group('mouth_sock'), TONES.mouth)
  return colors
}

/** The colours of one part of the body, vertex by vertex: `positions` are the part's own. */
export function colorsOf(
  model: ModelData,
  part: ModelPart,
  positions: Float32Array,
  index: Uint32Array,
  person: Person,
): Uint8Array {
  const group = (name: GroupName) => model.groups.get(name)!.subarray(part.start, part.start + part.count)
  if (part.name === 'tongue') return filled(part.count, TONES.tongue)
  if (part.name === 'teeth') {
    const colors = filled(part.count, TONES.teeth)
    paint(colors, soft(group('gums'), index, 1), TONES.gums)
    return colors
  }
  if (part.name === 'eyes') return eyeColors(positions, index, group, rgb(person.face?.eyes?.color ?? USUAL.eyes))
  return skinColors(model, part, index, person)
}
