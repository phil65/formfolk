import type { Made, Maker } from '../figure/build.js'
import type { BodyFacts, Part } from '../figure/types.js'
import { LIMBS } from '../model/names.js'
import { nameOfWearProgram } from '../person/look.js'
import { sortOf, USUAL } from '../person/shapes.js'
import type { Bottom, CustomGarment, Dress, Garment, Shoes, Top } from '../person/types.js'
import { wearOf } from '../person/usual.js'
import { type Body, bodyOf } from './body.js'
import { bottomPieces } from './bottoms.js'
import { MAX_WEAR_VERTICES, readPieces } from './check.js'
import { cutSheet } from './cut.js'
import { dressPieces } from './dress.js'
import { fallingBody, mixOf } from './fall.js'
import type { HungHulls } from './hang.js'
import { heardBodyOf, type WearProgram, wearRollOf } from './hear.js'
import { partOf } from './part.js'
import type { Falls, Piece } from './piece.js'
import { checkBuiltPart } from './program.js'
import type { Sheet } from './sheet.js'
import { shoePieces } from './shoes.js'
import { solidSheet } from './solid.js'
import { soleSheet } from './sole.js'
import { topPieces } from './tops.js'

/** Custom garments handed to `buildFigure(person, model, { wear })`, keyed by `from` path or program name. */
export type CustomWearMap = Readonly<Record<string, WearProgram | readonly Piece[]>>

/** A built-in garment as pieces: plain data in the coordinates of the limbs, the same for every body. */
export function piecesOf(garment: Garment, facts: BodyFacts, how: { tucked?: boolean } = {}): Piece[] {
  if (garment.kind === 'custom') {
    throw new Error(
      `Custom garment "${garment.from}" has no built-in pieces: run its .wear.ts program in your host and pass its pieces to buildFigure(person, model, { wear }) or runWearProgram().`,
    )
  }
  const body = bodyOf(facts)
  const sort = sortOf(garment.kind)
  if (sort === 'top') return topPieces(garment as Top, body, how)
  if (sort === 'dress') return dressPieces(garment as Dress, body)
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
 * are under trousers, a sweater, jacket or coat hangs over trousers, skirts and dresses even when it is listed before
 * them, and a shirt listed before trousers or a skirt is tucked in.
 */
export function layersOf(wear: readonly Garment[]): Worn[] {
  const sort = (garment: Garment) => sortOf(garment.kind)
  const rest = wear.filter((garment) => sort(garment) !== 'shoes')
  const last = rest.findLastIndex((garment) => sort(garment) === 'bottom' || sort(garment) === 'dress')
  const over = (garment: Garment, at: number) =>
    at < last && (garment.kind === 'sweater' || garment.kind === 'jacket' || garment.kind === 'coat')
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
  garmentIndex: number
  name: string
  garment: Garment
  pieces: readonly Piece[]
  sheets: Sheet[]
  /** 1 for each skin triangle that it hides. */
  covered: Uint8Array
}

/** The clothes so far. */
interface Under {
  /** Where the outermost of them lies over each skin vertex: x, y, z. */
  lies: Float32Array
  /** The body that one was cut from; none where nothing is worn. */
  from: (Body | undefined)[]
  /** How those that fall do it. */
  falls: Falls[]
  /** The bodies they were cut from, by their mix. */
  bodies: Map<string, Body>
  /** Exact horizontal hulls of previously hung rings, so outer hanging garments clear flared/pleated skirts in every direction. */
  hulls: HungHulls
}

/** How many rings of neighbours are looked at for what lies in front of a vertex. */
const RINGS = 4
/** In front of a vertex is what is this near to its normal, in squares of its edges, … */
const NEAR = 0.7
/** … and looks the same way: a cosine. Between the legs the other thigh does not. */
const ALONG = 0.5

/**
 * How far over each vertex of a body the clothes so far lie, in metres. Where the body they were cut from has the
 * vertex in the same place, they lie on its own normal. Else their vertices are elsewhere, and it is the furthest of
 * those that lie in front of the vertex, within the length of its edges.
 */
function underOf(body: Body, { lies, from }: Under): Float32Array {
  const { near, normals, count } = body
  const { positions } = body.facts
  const under = new Float32Array(count)
  const seen = new Int32Array(count).fill(-1)
  // This body falls at least as much as those under it, so cloth is not further over it than over the one it is from.
  const lifts = new Float32Array(count)
  for (let v = 0; v < count; v++) {
    const at = from[v]?.facts.positions
    if (!at || from[v] === body) continue
    const [x, y, z] = [lies[v * 3]! - at[v * 3]!, lies[v * 3 + 1]! - at[v * 3 + 1]!, lies[v * 3 + 2]! - at[v * 3 + 2]!]
    lifts[v] = Math.sqrt(x * x + y * y + z * z)
  }
  for (let v = 0; v < count; v++) {
    const [px, py, pz] = [positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!]
    const [nx, ny, nz] = [normals[v * 3]!, normals[v * 3 + 1]!, normals[v * 3 + 2]!]
    const at = from[v]?.facts.positions
    if (!at) continue
    if (at[v * 3] === px && at[v * 3 + 1] === py && at[v * 3 + 2] === pz) {
      const over = (lies[v * 3]! - px) * nx + (lies[v * 3 + 1]! - py) * ny + (lies[v * 3 + 2]! - pz) * nz
      under[v] = Math.max(0, over)
      continue
    }
    let edge = 0
    for (let i = near.start[v]!; i < near.start[v + 1]!; i++) {
      const w = near.list[i]! * 3
      edge += (positions[w]! - px) ** 2 + (positions[w + 1]! - py) ** 2 + (positions[w + 2]! - pz) ** 2
    }
    edge /= near.start[v + 1]! - near.start[v]!
    const found = [v]
    seen[v] = v
    let next = 0
    for (let ring = 0; ring <= RINGS; ring++) {
      const end = found.length
      for (; next < end; next++) {
        const w = found[next]!
        const same = normals[w * 3]! * nx + normals[w * 3 + 1]! * ny + normals[w * 3 + 2]! * nz
        if (same > ALONG && from[w] && from[w] !== body) {
          const [x, y, z] = [lies[w * 3]! - px, lies[w * 3 + 1]! - py, lies[w * 3 + 2]! - pz]
          const over = x * nx + y * ny + z * nz
          const beside = x * x + y * y + z * z - over * over
          if (beside <= NEAR * edge) under[v] = Math.max(under[v]!, Math.min(over, lifts[w]!))
        }
        if (ring === RINGS) continue
        for (let i = near.start[w]!; i < near.start[w + 1]!; i++) {
          const beside = near.list[i]!
          if (seen[beside] === v) continue
          seen[beside] = v
          found.push(beside)
        }
      }
    }
  }
  return under
}

/** The body that a garment is cut from: as it falls, but at least as much as what it lies over. */
function bodyUnder(bare: Body, falls: Falls | undefined, so: Under): Body {
  if (!falls) return bare
  so.falls.push(falls)
  const mix = mixOf(so.falls)
  if (!mix.length) return bare
  const name = JSON.stringify(mix)
  let body = so.bodies.get(name)
  if (!body) so.bodies.set(name, (body = fallingBody(bare, mix)))
  return body
}

function resolveCustom(
  garment: CustomGarment,
  facts: BodyFacts,
  person: Parameters<Maker>[1],
  custom?: CustomWearMap,
): readonly Piece[] {
  const name = nameOfWearProgram(garment.from)
  const entry = custom?.[garment.from] ?? custom?.[name]
  if (!entry) {
    throw new Error(
      `${person.name ?? 'This person'} wears a garment program, ${garment.from}, which formfolk does not run: ` +
        `read that file and run it in a sandbox of your own, then hand the result to buildFigure(person, model, { wear: { ${JSON.stringify(garment.from)}: pieces } }) ` +
        `or await runWearProgram(program, person, model) (docs/wear.md). wearProgramsOf(person) tells before.`,
    )
  }
  let raw: unknown = entry
  if (!Array.isArray(entry) && typeof (entry as WearProgram).make === 'function') {
    const program = entry as WearProgram
    raw = program.make(heardBodyOf(facts, person, garment), wearRollOf(person, program.name), {
      ...(garment.values ?? {}),
    })
    if (raw instanceof Promise) {
      // Attach directly on Promise.prototype so a shadowed/throwing own `then` getter cannot leave an unhandled rejection.
      Promise.prototype.then.call(raw, undefined, () => {})
      throw new Error(
        `Custom garment program "${garment.from}" returned a Promise inside synchronous buildFigure: await runWearProgram(program, person, model) first and pass its pieces to buildFigure(person, model, { wear }).`,
      )
    }
    if (typeof raw === 'object' && raw !== null) {
      let thenFn: unknown
      try {
        thenFn = (raw as PromiseLike<unknown>).then
      } catch {
        thenFn = undefined
      }
      if (typeof thenFn === 'function') {
        try {
          thenFn.call(raw, undefined, () => {})
        } catch {
          // Ignore throwing custom thenables when rejecting synchronous Promise returns.
        }
        throw new Error(
          `Custom garment program "${garment.from}" returned a Promise inside synchronous buildFigure: await runWearProgram(program, person, model) first and pass its pieces to buildFigure(person, model, { wear }).`,
        )
      }
    }
  }
  // Snapshot validated Piece[] once so mutable getters cannot bypass checks during mesh building (TOCTOU).
  const { pieces, problems } = readPieces(raw)
  if (problems.length || !pieces) {
    throw new Error(
      `Custom garment "${garment.from}" has invalid pieces:\n${problems.map(({ message }) => `- ${message}`).join('\n')}`,
    )
  }
  return pieces
}

/** One garment as sheets. `so` learns of it. */
function build(
  bare: Body,
  { garment, tucked }: Worn,
  garmentIndex: number,
  so: Under,
  person: Parameters<Maker>[1],
  custom?: CustomWearMap,
): Built {
  const pieces =
    garment.kind === 'custom'
      ? resolveCustom(garment, bare.facts, person, custom)
      : piecesOf(garment, bare.facts, { tucked })
  const name = garment.kind === 'custom' ? nameOfWearProgram(garment.from) : garment.kind
  const sameFalls = (a?: Falls, b?: Falls) => a?.share === b?.share && a?.until === b?.until
  let activeFalls = pieces[0]!.falls
  let body = bodyUnder(bare, activeFalls, so)
  const { lies, from } = so
  let under = underOf(body, so)
  let before = under.slice()
  const flushUnder = () => {
    const { positions } = body.facts
    for (let v = 0; v < body.count; v++) {
      if (under[v] === before[v]) continue
      from[v] = body
      for (let i = v * 3; i < v * 3 + 3; i++) lies[i] = positions[i]! + under[v]! * body.normals[i]!
    }
  }
  const { index } = body.facts
  const sheets: Sheet[] = []
  /** 1 for each skin vertex that lies deep under a piece, or in a closed sole. */
  const gone = new Uint8Array(body.count)
  let totalVertices = 0
  for (const piece of pieces) {
    if (!sameFalls(piece.falls, activeFalls)) {
      flushUnder()
      activeFalls = piece.falls
      body = bodyUnder(bare, activeFalls, so)
      under = underOf(body, so)
      before = under.slice()
    }
    const { limb, positions } = body.facts
    let sheet: Sheet
    if (piece.type === 'sole') {
      sheet = soleSheet(body, piece)
      sheets.push(sheet)
      if (piece.closed) {
        const foot = LIMBS.indexOf(`foot_${piece.side}`)
        for (let v = 0; v < body.count; v++) if (limb[v] === foot && positions[v * 3 + 1]! < piece.welt) gone[v] = 1
      }
    } else if (piece.type === 'solid') {
      sheet = solidSheet(body, piece, under)
      sheets.push(sheet)
    } else {
      const builtCut = cutSheet(
        body,
        piece,
        under,
        garment.kind === 'trousers' && (garment.length ?? USUAL.trousers.length) > 0.98 ? 0.014 : 0,
        so.hulls,
      )
      sheet = builtCut.sheet
      sheets.push(sheet)
      for (let v = 0; v < builtCut.reach.length; v++) if (builtCut.reach[v]! > under[v]!) under[v] = builtCut.reach[v]!
      if (builtCut.deep) for (let v = 0; v < body.count; v++) if (builtCut.deep[v]) gone[v] = 1
    }
    if (garment.kind === 'custom') {
      totalVertices += sheet.positions.length / 3
      if (totalVertices > MAX_WEAR_VERTICES) {
        throw new Error(
          `Custom garment "${garment.from}" produced ${totalVertices.toLocaleString('en-US')} vertices (limit ${MAX_WEAR_VERTICES.toLocaleString('en-US')}): use fewer rings or pieces`,
        )
      }
    }
  }
  flushUnder()
  const covered = new Uint8Array(index.length / 3)
  for (let t = 0; t < covered.length; t++) {
    if (gone[index[t * 3]!] && gone[index[t * 3 + 1]!] && gone[index[t * 3 + 2]!]) covered[t] = 1
  }
  return { garmentIndex, name, garment, pieces, sheets, covered }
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

/** The maker of clothes, with optional resolved custom `.wear.ts` garment pieces or sync programs. */
export function wearWith(
  facts: BodyFacts,
  person: Parameters<Maker>[1],
  custom?: CustomWearMap,
  tracked?: Map<number, Part[]>,
): Made {
  const body = bodyOf(facts)
  const under: Under = {
    lies: facts.positions.slice(),
    from: Array(body.count),
    falls: [],
    bodies: new Map(),
    hulls: [],
  }
  const list = wearOf(person)
  const indexOfGarment = new Map<Garment, number>()
  list.forEach((garment, i) => indexOfGarment.set(garment, i))
  const built = layersOf(list).map((worn) =>
    build(body, worn, indexOfGarment.get(worn.garment) ?? -1, under, person, custom),
  )
  const hidden = new Uint8Array(facts.index.length / 3)
  const parts: Part[] = []
  // From the outside in: each garment loses what the ones over it hide, then hides what is under itself.
  for (const { garmentIndex, name, garment, sheets, covered } of built.toReversed()) {
    const seen = sheets.map((sheet) => uncovered(sheet, hidden)).filter((sheet) => sheet.index.length > 0)
    if (seen.length) {
      // Group sheets by material kind so mixed-material garments (e.g. cloth + leather) keep each piece's material.
      const byMaterial = new Map<string, Sheet[]>()
      for (const sheet of seen) {
        const key = sheet.material.kind
        const group = byMaterial.get(key)
        if (group) group.push(sheet)
        else byMaterial.set(key, [sheet])
      }
      const garmentParts: Part[] = []
      let groupIndex = 0
      for (const [kind, group] of byMaterial) {
        const partName = groupIndex === 0 ? name : `${name}_${kind}`
        const part = partOf(facts, partName, group)
        if (garment.kind === 'custom') {
          const issues = checkBuiltPart(part, garment.from, facts.skeleton.skinning.length)
          if (issues.length) {
            throw new Error(
              `Custom garment "${garment.from}" built invalid geometry:\n${issues.map(({ message }) => `- ${message}`).join('\n')}`,
            )
          }
        }
        garmentParts.push(part)
        groupIndex++
      }
      parts.unshift(...garmentParts)
      if (tracked && garmentIndex >= 0) tracked.set(garmentIndex, garmentParts)
    }
    covered.forEach((is, t) => {
      if (is) hidden[t] = 1
    })
  }
  const soles = built.flatMap(({ garment, pieces, sheets }) =>
    garment.kind === 'custom'
      ? pieces.flatMap((piece, i) =>
          piece.type === 'sole' && (sheets[i]?.index.length ?? 0) > 0 ? [piece.height] : [],
        )
      : sortOf(garment.kind) === 'shoes'
        ? [(garment as Shoes).soleHeight ?? USUAL[(garment as Shoes).kind].soleHeight]
        : [],
  )
  return { parts, hidden, lift: soles.length ? Math.max(...soles) : 0 }
}

/** The maker of clothes: every garment of `wear` as a part, the skin under them hidden, the person on their soles. */
export const wear: Maker = (facts, person): Made => wearWith(facts, person)
