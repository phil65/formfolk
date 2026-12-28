import { nearestSkin, partOn } from '../figure/bind.js'
import type { Made, Maker } from '../figure/build.js'
import { mix, type Rgb, rgb } from '../figure/colors.js'
import { add, scaled, sub, unit } from '../figure/math.js'
import type { BodyFacts, Part, Vec3 } from '../figure/types.js'
import { USUAL } from '../person/shapes.js'
import type { Person } from '../person/types.js'
import { hairOf } from '../person/usual.js'
import { type Lock, sweep } from './lock.js'
import { emptyMesh, type Mesh, point } from './mesh.js'

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

/** A smooth line through points (Catmull and Rom), `between` points for each stretch. */
function through(points: readonly Vec3[], between: number): Vec3[] {
  const out: Vec3[] = []
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))]!
  for (let i = 0; i < points.length - 1; i++) {
    for (let k = 0; k < between; k++) {
      const t = k / between
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
      out.push(
        [0, 1, 2].map(
          (x) =>
            0.5 *
            (2 * b[x]! +
              (c[x]! - a[x]!) * t +
              (2 * a[x]! - 5 * b[x]! + 4 * c[x]! - d[x]!) * t * t +
              (3 * b[x]! - 3 * c[x]! + d[x]! - a[x]!) * t * t * t),
        ) as unknown as Vec3,
      )
    }
  }
  out.push(points.at(-1)!)
  return out
}

/** The skin of the face under points: for each the nearest vertex, its place and its normal. */
function faceUnder(facts: BodyFacts, points: readonly Vec3[]) {
  const near = nearestSkin(
    facts,
    points.flat(),
    (v) => facts.groups.hockey_mask[v] === 1 && !facts.groups.eye_sockets[v],
  )
  return points.map((_, i) => {
    const v = near[i]!
    const place = (from: Float32Array): Vec3 => [from[v * 3]!, from[v * 3 + 1]!, from[v * 3 + 2]!]
    return { vertex: v, at: place(facts.positions), normal: place(facts.normals), scale: facts.scale[v]! }
  })
}

/** A part of the face's hair: it moves with the skin vertex each of its points follows, face shapes and all. */
function onFace(facts: BodyFacts, name: string, mesh: Mesh, follows: readonly number[]): Part {
  return partOn(facts, {
    name,
    material: { kind: 'hair', roughness: 0.7, doubleSided: true },
    positions: Float32Array.from(mesh.positions),
    index: Uint32Array.from(mesh.index),
    color: Uint8Array.from(mesh.colors),
    follows: Uint32Array.from(follows),
  })
}

/** The colour of brows and lashes: their own, else the hair's, and for the bald the usual hair's. */
function browColor(person: Person): Rgb {
  const own = person.face?.brows?.color
  return own ? rgb(own) : mix(rgb(hairOf(person).color ?? USUAL.hair.color), [0, 0, 0], 0.25)
}

/**
 * The brows: one lock each over the brow's five landmarks, from the nose outwards, lying on the skin. Their height is
 * the face's (`face.brows.height` moves the landmarks), `thick` makes them wider.
 */
export const brows: Maker = (facts, person): Made => {
  const mesh = emptyMesh()
  const follows: number[] = []
  const color = browColor(person)
  const skin = rgb(person.skin?.color ?? USUAL.skin.color)
  const thick = 1.3 ** (person.face?.brows?.thick ?? 0)
  for (const names of [
    ['f21', 'f20', 'f19', 'f18', 'f17'],
    ['f22', 'f23', 'f24', 'f25', 'f26'],
  ]) {
    const marks = names.map((name) => facts.landmarks[name]!)
    // A tail beyond the outer end, running out.
    const line = through([...marks, add(marks[4]!, scaled(sub(marks[4]!, marks[3]!), 0.45))], 3)
    const under = faceUnder(facts, line)
    const lock: Lock = { points: [], out: [], wide: [], thick: [], color, tip: color, edge: mix(color, skin, 0.5) }
    line.forEach((at, i) => {
      const t = i / (line.length - 1)
      const { at: surface, normal, scale } = under[i]!
      // On the skin under it: its place across the skin stays, its height is the skin's.
      const off = (at[0] - surface[0]) * normal[0] + (at[1] - surface[1]) * normal[1] + (at[2] - surface[2]) * normal[2]
      lock.points.push(add(sub(at, scaled(normal, off)), scaled(normal, 0.0008 * scale)))
      lock.out.push(normal)
      lock.wide.push(scale * thick * 0.0068 * (0.35 + 0.65 * smooth(t / 0.2)) * (1 - 0.82 * smooth((t - 0.4) / 0.6)))
      lock.thick.push(scale * 0.0009)
      // Each ring of the lock hangs on the skin under its middle: the brow moves as one with the skin.
      follows.push(under[i]!.vertex, under[i]!.vertex, under[i]!.vertex)
    })
    sweep(mesh, lock)
  }
  return { parts: [onFace(facts, 'brows', mesh, follows)] }
}

const DEG = 180 / Math.PI

/**
 * The edge of an upper lid as skin vertices, from the corner at the nose over the top to the outer corner: the skin
 * that borders on the eye's socket, above the line between the corners.
 */
function upperLid(facts: BodyFacts, side: 'left' | 'right'): number[] {
  const { index, positions, groups, landmarks } = facts
  const eye = landmarks[`eye_${side}`]!
  const outwards = side === 'left' ? 1 : -1
  const [inner, outer] = (side === 'left' ? ['f42', 'f45'] : ['f39', 'f36']).map((name) => landmarks[name]!)
  // Turned so that 0 is the outer corner, 90 the top of the eye and 180 towards the nose.
  const angle = (x: number, y: number) => Math.atan2(y - eye[1], (x - eye[0]) * outwards) * DEG
  const from = angle(outer![0], outer![1])
  const to = angle(inner![0], inner![1])
  const rim = new Map<number, number>()
  for (let t = 0; t < index.length; t += 3) {
    const corners = [index[t]!, index[t + 1]!, index[t + 2]!]
    if (!corners.some((v) => groups.eye_sockets[v]) || corners.every((v) => groups.eye_sockets[v])) continue
    for (const v of corners) {
      if (groups.eye_sockets[v]) continue
      const x = positions[v * 3]!
      const y = positions[v * 3 + 1]!
      if (Math.abs(x - eye[0]) > 0.03 * facts.scale[v]! || Math.sign(x - (landmarks.f27?.[0] ?? 0)) !== outwards)
        continue
      const at = angle(x, y)
      if (at > from && at < (to < 0 ? to + 360 : to)) rim.set(v, at)
    }
  }
  return [...rim.keys()].sort((a, b) => rim.get(b)! - rim.get(a)!)
}

/**
 * The lashes of the upper lids: a dark strip that stands off the lid's edge, longest towards the outer corner. Each
 * piece hangs on the vertex of the lid it stands on, so it closes with the eye.
 */
export const lashes: Maker = (facts, person): Made => {
  const mesh = emptyMesh()
  const follows: number[] = []
  const color = mix(browColor(person), [0, 0, 0], 0.5)
  // Fuller on a woman's build, lighter on a man's.
  const full = { woman: 1.25, person: 1, man: 0.7 }[person.body?.build ?? 'person']
  for (const side of ['left', 'right'] as const) {
    const rim = upperLid(facts, side)
    const outwards = side === 'left' ? 1 : -1
    // Three points for each vertex of the lid: the root's upper and lower edge, which show from the front as a
    // dark line, and the tip.
    const rows = rim.map((v, i) => {
      const t = i / (rim.length - 1)
      const at: Vec3 = [facts.positions[v * 3]!, facts.positions[v * 3 + 1]!, facts.positions[v * 3 + 2]!]
      const scale = facts.scale[v]!
      const long = full * scale * 0.0055 * smooth((t - 0.05) / 0.5) * (1 - 0.3 * smooth((t - 0.85) / 0.15))
      const high = full * scale * 0.0009 * smooth(t / 0.25) * (1 - 0.5 * smooth((t - 0.85) / 0.15))
      const way = unit([0.45 * outwards * t, 0.22, 0.8])
      follows.push(v, v, v)
      return [
        point(mesh, add(at, [0, high, 0.0002 * scale]), color),
        point(mesh, add(at, [0, -0.0002 * scale, 0.0002 * scale]), color),
        point(mesh, add(at, scaled(way, long)), color),
      ] as const
    })
    for (let i = 0; i < rows.length - 1; i++) {
      const [a, b, c] = rows[i]!
      const [d, e, f] = rows[i + 1]!
      mesh.index.push(a, c, d, c, f, d, b, e, c, c, e, f, a, d, b, b, d, e)
    }
  }
  return { parts: [onFace(facts, 'lashes', mesh, follows)] }
}
