import type { Made, Maker } from '../figure/build.js'
import type { BodyFacts, Part } from '../figure/types.js'
import { LIMBS } from '../model/names.js'
import { sortOf, USUAL } from '../person/shapes.js'
import type { Bottom, Garment, Shoes, Top } from '../person/types.js'
import { wearOf } from '../person/usual.js'
import { type Body, bodyOf } from './body.js'
import { bottomPieces } from './bottoms.js'
import { cutSheet } from './cut.js'
import { fallingBody } from './fall.js'
import { partOf } from './part.js'
import type { Piece } from './piece.js'
import type { Sheet } from './sheet.js'
import { shoePieces } from './shoes.js'
import { solidSheet } from './solid.js'
import { soleSheet } from './sole.js'
import { topPieces } from './tops.js'

/** A garment as pieces: plain data in the coordinates of the limbs, the same for every body. */
export function piecesOf(garment: Garment, facts: BodyFacts, how: { tucked?: boolean } = {}): Piece[] {
  const body = bodyOf(facts)
  const sort = sortOf(garment.kind)
  if (sort === 'top') return topPieces(garment as Top, body, how)
  if (sort === 'bottom') return bottomPieces(garment as Bottom, body)
  return shoePieces(garment as Shoes, body)
}

/** A garment as it is worn. */
export interface Worn {
  garment: Garment
  /** A shirt that ends inside trousers or a skirt. */
  tucked: boolean
}

/**
 * What is worn, from the inside out. The list's order holds, with what everybody expects of clothes: shoes and boots
 * are under trousers, a sweater or a jacket hangs over trousers and skirts even when it is listed before them, and a
 * shirt listed before them is tucked in.
 */
export function layersOf(wear: readonly Garment[]): Worn[] {
  const sort = (garment: Garment) => sortOf(garment.kind)
  const rest = wear.filter((garment) => sort(garment) !== 'shoes')
  const last = rest.findLastIndex((garment) => sort(garment) === 'bottom')
  const over = (garment: Garment, at: number) => at < last && (garment.kind === 'sweater' || garment.kind === 'jacket')
  const ordered = [
    ...wear.filter((garment) => sort(garment) === 'shoes'),
    ...rest.slice(0, last + 1).filter((garment, at) => !over(garment, at)),
    ...rest.filter(over),
    ...rest.slice(last + 1),
  ]
  return ordered.map((garment, at) => ({
    garment,
    tucked: garment.kind === 'shirt' && ordered.slice(at + 1).some((later) => sort(later) === 'bottom'),
  }))
}

interface Built {
  garment: Garment
  sheets: Sheet[]
  /** 1 for each skin triangle that it hides. */
  covered: Uint8Array
}

/** The clothes so far. */
interface Under {
  /** Where the outermost of them lies over each skin vertex: x, y, z. */
  lies: Float32Array
  /** How much the most hanging of them falls (`Falls.share`). */
  falls: number
}

/** One garment as sheets. `so` learns of it. */
function build(bare: Body, { garment, tucked }: Worn, so: Under): Built {
  const pieces = piecesOf(garment, bare.facts, { tucked })
  // The pieces of a garment fall as one, and at least as much as what they lie over.
  const falls = pieces[0]!.falls
  if (falls) so.falls = Math.max(so.falls, falls.share)
  const body = falls ? fallingBody(bare, { ...falls, share: so.falls }) : bare
  const { lies } = so
  /** How far over each vertex of this body the clothes lie, in metres. */
  const under = new Float32Array(body.count)
  for (let v = 0; v < body.count; v++) {
    let over = 0
    for (let i = v * 3; i < v * 3 + 3; i++) over += (lies[i]! - body.facts.positions[i]!) * body.normals[i]!
    under[v] = Math.max(0, over)
  }
  const before = under.slice()
  const { index } = body.facts
  const sheets: Sheet[] = []
  const { limb, positions } = body.facts
  /** 1 for each skin vertex that lies deep under a piece, or in a closed sole. */
  const gone = new Uint8Array(body.count)
  for (const piece of pieces) {
    if (piece.type === 'sole') {
      sheets.push(soleSheet(body, piece))
      if (!piece.closed) continue
      const foot = LIMBS.indexOf(`foot_${piece.side}`)
      for (let v = 0; v < body.count; v++) if (limb[v] === foot && positions[v * 3 + 1]! < piece.welt) gone[v] = 1
    } else if (piece.type === 'solid') sheets.push(solidSheet(body, piece, under))
    else {
      const { sheet, reach, deep } = cutSheet(
        body,
        piece,
        under,
        garment.kind === 'trousers' && (garment.length ?? USUAL.trousers.length) > 0.98 ? 0.014 : 0,
      )
      sheets.push(sheet)
      for (let v = 0; v < reach.length; v++) if (reach[v]! > under[v]!) under[v] = reach[v]!
      if (deep) for (let v = 0; v < body.count; v++) if (deep[v]) gone[v] = 1
    }
  }
  for (let v = 0; v < body.count; v++) {
    if (under[v] === before[v]) continue
    for (let i = v * 3; i < v * 3 + 3; i++) lies[i] = positions[i]! + under[v]! * body.normals[i]!
  }
  const covered = new Uint8Array(index.length / 3)
  for (let t = 0; t < covered.length; t++) {
    if (gone[index[t * 3]!] && gone[index[t * 3 + 1]!] && gone[index[t * 3 + 2]!]) covered[t] = 1
  }
  return { garment, sheets, covered }
}

/** A sheet without the triangles that lie over hidden skin. */
function uncovered(sheet: Sheet, hidden: Uint8Array): Sheet {
  const keep = sheet.source.map((source) => source < 0 || !hidden[source])
  if (keep.every(Boolean)) return sheet
  return {
    ...sheet,
    index: sheet.index.filter((_, corner) => keep[Math.floor(corner / 3)]),
    source: sheet.source.filter((_, triangle) => keep[triangle]),
  }
}

/** The maker of clothes: every garment of `wear` as a part, the skin under them hidden, the person on their soles. */
export const wear: Maker = (facts, person): Made => {
  const body = bodyOf(facts)
  const under: Under = { lies: facts.positions.slice(), falls: 0 }
  const built = layersOf(wearOf(person)).map((worn) => build(body, worn, under))
  const hidden = new Uint8Array(facts.index.length / 3)
  const parts: Part[] = []
  // From the outside in: each garment loses what the ones over it hide, then hides what is under itself.
  for (const { garment, sheets, covered } of built.toReversed()) {
    const seen = sheets.map((sheet) => uncovered(sheet, hidden)).filter((sheet) => sheet.index.length > 0)
    if (seen.length) parts.unshift(partOf(facts, garment.kind, seen))
    covered.forEach((is, t) => {
      if (is) hidden[t] = 1
    })
  }
  const soles = built.flatMap(({ garment }) =>
    sortOf(garment.kind) === 'shoes'
      ? [(garment as Shoes).soleHeight ?? USUAL[(garment as Shoes).kind].soleHeight]
      : [],
  )
  return { parts, hidden, lift: soles.length ? Math.max(...soles) : 0 }
}
