import { type Body, limbsOf } from './body.js'
import { clip, clothOf } from './cloth.js'
import type { Sole } from './piece.js'
import { addPoint, borderOf, type Sheet, sheetOf, weightsBetween } from './sheet.js'

/**
 * What one shoe stands on: the underside of the foot up to the welt, pressed flat `height` under the bare sole, a wall
 * around it up to the welt, and a ledge from there in to where the shoe begins.
 */
export function soleSheet(body: Body, piece: Sole): Sheet {
  const { facts, normals, count } = body
  const [limb] = limbsOf({ limb: 'foot', side: piece.side })
  const below = Float32Array.from({ length: count }, (_, v) =>
    facts.limb[v] === limb ? piece.welt - facts.positions[v * 3 + 1]! : -1,
  )
  const triangles: number[] = []
  for (let t = 0; t < facts.index.length / 3; t++) {
    if ([0, 1, 2].some((k) => below[facts.index[t * 3 + k]!]! > 0)) triangles.push(t)
  }
  const cloth = clip(clothOf(facts.index, triangles), below)
  const { out } = piece
  let middle = [0, 0]
  for (const v of cloth.skin) middle = [middle[0]! + facts.positions[v * 3]!, middle[1]! + facts.positions[v * 3 + 2]!]
  middle = middle.map((sum) => sum / cloth.skin.length)

  const sheet = sheetOf(piece.material ?? 'leather')
  /** A vertex of the cloth where the shoe's own surface is, `further` metres out to the side, at a height. */
  const pointOf = (vertex: number, further: number, height?: number) => {
    const skin = cloth.skin.slice(vertex * 3, vertex * 3 + 3)
    const share = cloth.share.slice(vertex * 3, vertex * 3 + 3)
    const position: [number, number, number] = [0, 0, 0]
    const outwards = [0, 0]
    skin.forEach((v, k) => {
      for (let a = 0; a < 3; a++) position[a]! += share[k]! * (facts.positions[v * 3 + a]! + out * normals[v * 3 + a]!)
      outwards[0]! += share[k]! * normals[v * 3]!
      outwards[1]! += share[k]! * normals[v * 3 + 2]!
    })
    const length = Math.sqrt(outwards[0]! ** 2 + outwards[1]! ** 2) || 1
    position[0] += (further * outwards[0]!) / length
    position[2] += (further * outwards[1]!) / length
    if (height !== undefined) position[1] = height
    return { position, skin, share, ...weightsBetween(facts, skin, share) }
  }
  const border = borderOf(cloth.index)
  const onBorder = new Set(border.flatMap(([a, b]) => [a, b]))
  const many = cloth.skin.length / 3
  // The underside: flat, and as wide as the wall at its border.
  for (let v = 0; v < many; v++)
    addPoint(sheet, pointOf(v, onBorder.has(v) ? piece.edge : 0, -piece.height), piece.color)
  sheet.index.push(...cloth.index)
  sheet.source.push(...cloth.source.map(() => -1))
  const fresh = (v: number, further: number) => addPoint(sheet, pointOf(v, further), piece.color)
  const flat = (v: number, further: number) => addPoint(sheet, pointOf(v, further, -piece.height), piece.color)
  /** Two triangles between a row above and a row below, turned to face away from the middle of the foot, or up. */
  const band = (a: number, b: number, c: number, d: number, up: boolean) => {
    const p = (v: number, axis: number) => sheet.positions[v * 3 + axis]!
    const u = [0, 1, 2].map((axis) => p(b, axis) - p(a, axis))
    const w = [0, 1, 2].map((axis) => p(c, axis) - p(a, axis))
    const normal = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!]
    const faces = up ? normal[1]! : normal[0]! * (p(a, 0) - middle[0]!) + normal[2]! * (p(a, 2) - middle[1]!)
    if (faces >= 0) sheet.index.push(a, b, c, b, d, c)
    else sheet.index.push(a, c, b, b, c, d)
    sheet.source.push(-1, -1)
  }
  // Each piece of the wall and of the ledge has corners of its own: flat faces with hard edges, as a sole has.
  for (const [a, b] of border) {
    band(fresh(a, piece.edge), fresh(b, piece.edge), flat(a, piece.edge), flat(b, piece.edge), false)
    if (piece.edge > 1e-6) band(fresh(a, 0), fresh(b, 0), fresh(a, piece.edge), fresh(b, piece.edge), true)
  }
  return sheet
}
