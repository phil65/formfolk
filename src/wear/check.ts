/** Checks and snapshots `Piece[]` returned by a `.wear.ts` program, with agent-friendly messages and strict bounds. */
import { MATERIAL_KINDS } from '../figure/pack.js'
import type { MaterialKind } from '../figure/types.js'
import { nearest } from '../person/find.js'
import { nameOf, type Problem, reasonOf } from '../person/problem.js'
import { color as colorTest, got, isRecord } from '../person/shapes.js'
import type { Cut, Falls, Neckline, Piece, Pleats, Region, Ring, Side, Solid, Sole } from './piece.js'

/** Hard bounds so a garment program stays fast and within mesh budgets. */
export const MAX_PIECES = 64
export const MAX_REGIONS = 16
export const MAX_EASE = 16
export const MAX_RINGS = 48
export const MAX_PLEATS = 48
export const MAX_SMOOTH = 60
export const MAX_WEAR_VERTICES = 40_000

const MOST_PROBLEMS = 20
const LIMB_WORDS = ['torso', 'neck', 'arm', 'hand', 'leg', 'foot'] as const
const SIDE_WORDS = ['left', 'right'] as const
const PIECE_TYPES = ['cut', 'sole', 'solid'] as const

const CUT_KEYS = [
  'type',
  'color',
  'material',
  'falls',
  'from',
  'neck',
  'out',
  'ease',
  'smooth',
  'rim',
  'covers',
  'hang',
  'tail',
]
const SOLE_KEYS = ['type', 'color', 'material', 'falls', 'side', 'height', 'welt', 'out', 'edge', 'closed']
const SOLID_KEYS = ['type', 'color', 'material', 'falls', 'shape', 'at', 'out']
const REGION_KEYS = ['limb', 'side', 'along', 'level', 'around', 'height']
const NECK_KEYS = ['wide', 'forward', 'aspect', 'drop', 'back', 'front', 'v', 'square', 'band']
const RING_KEYS = ['level', 'out', 'spread', 'pleats']
const PLEAT_KEYS = ['count', 'depth', 'sharp']
const FALLS_KEYS = ['share', 'until']
const AT_KEYS = ['limb', 'side', 'along', 'around']

type Path = Problem['path']

const err = (message: string, path: Path, field?: string): Problem => ({
  message,
  severity: 'error',
  path,
  ...(field !== undefined && { field }),
})

const finite = (v: unknown, low: number, high: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= low && v <= high

/** Reads every own enumerable property of a record once into a fresh plain map (no double getter reads). */
function snapRecord(value: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null)
  for (const key of Object.keys(value)) out[key] = value[key]
  return out
}

/**
 * Reads an untrusted array once into a fresh dense array, capturing `length` once, enforcing `<= max`, and rejecting
 * sparse holes or inherited prototype indices (`Object.hasOwn`).
 */
function snapArray(
  value: unknown,
  max: number,
):
  | { kind: 'ok'; items: unknown[] }
  | { kind: 'not-array' }
  | { kind: 'too-long'; length: number }
  | { kind: 'sparse' } {
  if (!Array.isArray(value)) return { kind: 'not-array' }
  const len = value.length
  if (!Number.isInteger(len) || len < 0 || len > max) return { kind: 'too-long', length: len }
  const items: unknown[] = new Array(len)
  for (let i = 0; i < len; i++) {
    if (!Object.hasOwn(value, i)) return { kind: 'sparse' }
    items[i] = value[i]
  }
  return { kind: 'ok', items }
}

function checkKeys(obj: Record<string, unknown>, allowed: readonly string[], path: Path, out: Problem[]): void {
  const here = nameOf(path)
  const prefix = here ? `${here}: ` : ''
  for (const key of Object.keys(obj)) {
    if (allowed.includes(key)) continue
    const near = nearest(key, allowed)
    const hint = near ? `did you mean "${near}"?` : `allowed fields are ${allowed.join(', ')}`
    out.push(err(`${prefix}no field is called "${key}"; ${hint}`, [...path, key], key))
  }
}

function readNumber(
  value: unknown,
  low: number,
  high: number,
  path: Path,
  out: Problem[],
  what = `a number from ${low} to ${high}`,
  integer = false,
): number | undefined {
  const ok = finite(value, low, high) && (!integer || Number.isInteger(value))
  if (ok) return value
  out.push(err(`${nameOf(path)} must be ${what}, got ${got(value)}`, path, `${path.at(-1)}`))
  return undefined
}

function readRange(
  value: unknown,
  low: number,
  high: number,
  mode: 'asc' | 'wrap' | 'distinct',
  path: Path,
  out: Problem[],
): [number, number] | undefined {
  const snap = snapArray(value, 2)
  if (snap.kind !== 'ok' || snap.items.length !== 2) {
    out.push(
      err(
        `${nameOf(path)} must be [from, to] with two numbers from ${low} to ${high}, got ${snap.kind === 'sparse' ? 'a sparse array' : got(value)}`,
        path,
        `${path.at(-1)}`,
      ),
    )
    return undefined
  }
  const [a, b] = snap.items
  if (!finite(a, low, high) || !finite(b, low, high)) {
    out.push(
      err(
        `${nameOf(path)} must be [from, to] with two numbers from ${low} to ${high}, got ${got([a, b])}`,
        path,
        `${path.at(-1)}`,
      ),
    )
    return undefined
  }
  if (mode === 'asc' && a >= b) {
    out.push(err(`${nameOf(path)} must have from < to, got ${got([a, b])}`, path, `${path.at(-1)}`))
    return undefined
  }
  if (mode === 'distinct' && a === b) {
    out.push(err(`${nameOf(path)} must have from !== to, got ${got([a, b])}`, path, `${path.at(-1)}`))
    return undefined
  }
  return [a, b]
}

function readRegion(value: unknown, path: Path, out: Problem[], allowReversed = false): Region | undefined {
  if (!isRecord(value)) {
    out.push(err(`${nameOf(path)} must be a region like { limb: "torso", level: [0, 0.8] }, got ${got(value)}`, path))
    return undefined
  }
  const rec = snapRecord(value)
  checkKeys(rec, REGION_KEYS, path, out)
  const limb = rec.limb
  if (!LIMB_WORDS.includes(limb as never)) {
    const near = typeof limb === 'string' ? nearest(limb, LIMB_WORDS) : undefined
    const hint = near ? `; did you mean "${near}"?` : ''
    out.push(
      err(
        `${nameOf([...path, 'limb'])} must be one of ${LIMB_WORDS.map((w) => `"${w}"`).join(', ')}${hint}, got ${got(limb)}`,
        [...path, 'limb'],
        'limb',
      ),
    )
  }
  const side = rec.side
  if (side !== undefined && !SIDE_WORDS.includes(side as never)) {
    out.push(err(`${nameOf([...path, 'side'])} must be "left" or "right", got ${got(side)}`, [...path, 'side'], 'side'))
  }
  const order = allowReversed ? 'distinct' : 'asc'
  const along = rec.along !== undefined ? readRange(rec.along, 0, 1, order, [...path, 'along'], out) : undefined
  const level = rec.level !== undefined ? readRange(rec.level, 0, 9, order, [...path, 'level'], out) : undefined
  const around = rec.around !== undefined ? readRange(rec.around, 0, 1, 'wrap', [...path, 'around'], out) : undefined
  const height = rec.height !== undefined ? readRange(rec.height, 0, 9, order, [...path, 'height'], out) : undefined
  if (!LIMB_WORDS.includes(limb as never)) return undefined
  return {
    limb: limb as Region['limb'],
    ...(SIDE_WORDS.includes(side as never) && { side: side as Side }),
    ...(along && { along }),
    ...(level && { level }),
    ...(around && { around }),
    ...(height && { height }),
  }
}

function readNeckline(value: unknown, path: Path, out: Problem[]): Neckline | undefined {
  if (!isRecord(value)) {
    out.push(err(`${nameOf(path)} must be a neckline like { wide: 1.45, forward: 0.45 }, got ${got(value)}`, path))
    return undefined
  }
  const rec = snapRecord(value)
  checkKeys(rec, NECK_KEYS, path, out)
  const wide = rec.wide !== undefined ? readNumber(rec.wide, 0.1, 4, [...path, 'wide'], out) : undefined
  const forward = rec.forward !== undefined ? readNumber(rec.forward, -2, 3, [...path, 'forward'], out) : undefined
  const aspect = rec.aspect !== undefined ? readNumber(rec.aspect, 0.3, 3, [...path, 'aspect'], out) : undefined
  const drop = rec.drop !== undefined ? readNumber(rec.drop, 0, 3, [...path, 'drop'], out) : undefined
  const back = rec.back !== undefined ? readNumber(rec.back, -2, 2, [...path, 'back'], out) : undefined
  const front = rec.front !== undefined ? readNumber(rec.front, -2, 2, [...path, 'front'], out) : undefined
  const v = rec.v !== undefined ? readNumber(rec.v, 0, 4, [...path, 'v'], out) : undefined
  const band = rec.band !== undefined ? readNumber(rec.band, 0.05, 2, [...path, 'band'], out) : undefined
  let square: Neckline['square']
  if (rec.square !== undefined) {
    const sqPath = [...path, 'square']
    if (!isRecord(rec.square)) {
      out.push(
        err(
          `${nameOf(sqPath)} must be { wide, deep } like { wide: 1.5, deep: 0.8 }, got ${got(rec.square)}`,
          sqPath,
          'square',
        ),
      )
    } else {
      const sq = snapRecord(rec.square)
      checkKeys(sq, ['wide', 'deep'], sqPath, out)
      const sqWide = readNumber(sq.wide, 0.3, 3.5, [...sqPath, 'wide'], out)
      const sqDeep = readNumber(sq.deep, 0.1, 3, [...sqPath, 'deep'], out)
      if (sqWide !== undefined && sqDeep !== undefined) square = { wide: sqWide, deep: sqDeep }
    }
  }
  return {
    ...(wide !== undefined && { wide }),
    ...(forward !== undefined && { forward }),
    ...(aspect !== undefined && { aspect }),
    ...(drop !== undefined && { drop }),
    ...(back !== undefined && { back }),
    ...(front !== undefined && { front }),
    ...(v !== undefined && { v }),
    ...(square && { square }),
    ...(band !== undefined && { band }),
  }
}

function readRing(value: unknown, path: Path, out: Problem[]): Ring | undefined {
  if (!isRecord(value)) {
    out.push(err(`${nameOf(path)} must be a ring like { level: 1.2, out: 0.04 }, got ${got(value)}`, path))
    return undefined
  }
  const rec = snapRecord(value)
  checkKeys(rec, RING_KEYS, path, out)
  const level = readNumber(rec.level, 0, 4, [...path, 'level'], out)
  const ringOut = readNumber(rec.out, 0, 0.5, [...path, 'out'], out, 'a number from 0 to 0.5 (metres)')
  const spread =
    rec.spread !== undefined
      ? readNumber(rec.spread, 0, 0.5, [...path, 'spread'], out, 'a number from 0 to 0.5 (metres)')
      : undefined
  let pleats: Pleats | undefined
  if (rec.pleats !== undefined) {
    const pPath = [...path, 'pleats']
    if (!isRecord(rec.pleats)) {
      out.push(
        err(
          `${nameOf(pPath)} must be { count, depth, sharp? } like { count: 16, depth: 0.015 }, got ${got(rec.pleats)}`,
          pPath,
          'pleats',
        ),
      )
    } else {
      const p = snapRecord(rec.pleats)
      checkKeys(p, PLEAT_KEYS, pPath, out)
      const count = readNumber(
        p.count,
        1,
        MAX_PLEATS,
        [...pPath, 'count'],
        out,
        `an integer from 1 to ${MAX_PLEATS}`,
        true,
      )
      const depth = readNumber(p.depth, 0, 0.08, [...pPath, 'depth'], out, 'a number from 0 to 0.08 (metres)')
      const sharp = p.sharp !== undefined ? readNumber(p.sharp, 0, 1, [...pPath, 'sharp'], out) : undefined
      if (count !== undefined && depth !== undefined) {
        pleats = { count, depth, ...(sharp !== undefined && { sharp }) }
      }
    }
  }
  if (level === undefined || ringOut === undefined) return undefined
  return {
    level,
    out: ringOut,
    ...(spread !== undefined && { spread }),
    ...(pleats && { pleats }),
  }
}

function readStuff(
  rec: Record<string, unknown>,
  path: Path,
  out: Problem[],
): { color: string; material?: MaterialKind; falls?: Falls } {
  const colErr = colorTest(rec.color)
  if (colErr) {
    const colPath = [...path, 'color']
    out.push(
      err(
        colorTest.mistake?.(nameOf(colPath), rec.color) ??
          `${nameOf(colPath)} must be ${colErr}, got ${got(rec.color)}`,
        colPath,
        'color',
      ),
    )
  }
  let material: MaterialKind | undefined
  if (rec.material !== undefined) {
    if (!MATERIAL_KINDS.includes(rec.material as never)) {
      const matPath = [...path, 'material']
      out.push(
        err(
          `${nameOf(matPath)} must be one of ${MATERIAL_KINDS.map((m) => `"${m}"`).join(', ')}, got ${got(rec.material)}`,
          matPath,
          'material',
        ),
      )
    } else {
      material = rec.material as MaterialKind
    }
  }
  let falls: Falls | undefined
  if (rec.falls !== undefined) {
    const fPath = [...path, 'falls']
    if (!isRecord(rec.falls)) {
      out.push(
        err(`${nameOf(fPath)} must be { share, until? } like { share: 1 }, got ${got(rec.falls)}`, fPath, 'falls'),
      )
    } else {
      const f = snapRecord(rec.falls)
      checkKeys(f, FALLS_KEYS, fPath, out)
      const share = readNumber(f.share, 0, 1, [...fPath, 'share'], out)
      const until = f.until !== undefined ? readNumber(f.until, 0, 2, [...fPath, 'until'], out) : undefined
      if (share !== undefined) falls = { share, ...(until !== undefined && { until }) }
    }
  }
  return {
    color: typeof rec.color === 'string' ? rec.color : '#000000',
    ...(material && { material }),
    ...(falls && { falls }),
  }
}

function readCut(rec: Record<string, unknown>, path: Path, out: Problem[]): Cut {
  checkKeys(rec, CUT_KEYS, path, out)
  const stuff = readStuff(rec, path, out)
  const fromPath = [...path, 'from']
  const from: Region[] = []
  const fromSnap = snapArray(rec.from, MAX_REGIONS)
  if (fromSnap.kind !== 'ok' || fromSnap.items.length === 0) {
    out.push(
      err(
        `${nameOf(fromPath)} must be a list of 1 to ${MAX_REGIONS} regions, got ${fromSnap.kind === 'sparse' ? 'a sparse array' : got(rec.from)}`,
        fromPath,
        'from',
      ),
    )
  } else {
    for (let r = 0; r < fromSnap.items.length; r++) {
      const region = readRegion(fromSnap.items[r], [...fromPath, r], out)
      if (region) from.push(region)
    }
  }
  const cutOut = readNumber(rec.out, 0, 0.15, [...path, 'out'], out, 'a number from 0 to 0.15 (metres)') ?? 0
  const neck = rec.neck !== undefined ? readNeckline(rec.neck, [...path, 'neck'], out) : undefined
  let ease: Cut['ease']
  if (rec.ease !== undefined) {
    const ePath = [...path, 'ease']
    const easeSnap = snapArray(rec.ease, MAX_EASE)
    if (easeSnap.kind !== 'ok') {
      out.push(
        err(
          `${nameOf(ePath)} must be a list of up to ${MAX_EASE} ease entries, got ${easeSnap.kind === 'sparse' ? 'a sparse array' : got(rec.ease)}`,
          ePath,
          'ease',
        ),
      )
    } else {
      ease = []
      for (let i = 0; i < easeSnap.items.length; i++) {
        const entryPath = [...ePath, i]
        const rawEntry = easeSnap.items[i]
        if (!isRecord(rawEntry)) {
          out.push(err(`${nameOf(entryPath)} must be { in: Region, out: number }, got ${got(rawEntry)}`, entryPath))
          continue
        }
        const entry = snapRecord(rawEntry)
        checkKeys(entry, ['in', 'out'], entryPath, out)
        const region = readRegion(entry.in, [...entryPath, 'in'], out, true)
        const amount = readNumber(entry.out, 0, 0.3, [...entryPath, 'out'], out, 'a number from 0 to 0.3 (metres)')
        if (region && amount !== undefined) ease.push({ in: region, out: amount })
      }
    }
  }
  const smooth =
    rec.smooth !== undefined
      ? readNumber(rec.smooth, 0, MAX_SMOOTH, [...path, 'smooth'], out, `an integer from 0 to ${MAX_SMOOTH}`, true)
      : undefined
  const rim =
    rec.rim !== undefined
      ? readNumber(rec.rim, 0, 0.04, [...path, 'rim'], out, 'a number from 0 to 0.04 (metres)')
      : undefined
  let covers: Cut['covers']
  if (rec.covers !== undefined) {
    if (rec.covers === 'all') {
      covers = 'all'
    } else {
      const cPath = [...path, 'covers']
      const coversSnap = snapArray(rec.covers, MAX_REGIONS)
      if (coversSnap.kind !== 'ok') {
        out.push(
          err(
            `${nameOf(cPath)} must be "all" or a list of up to ${MAX_REGIONS} regions, got ${coversSnap.kind === 'sparse' ? 'a sparse array' : got(rec.covers)}`,
            cPath,
            'covers',
          ),
        )
      } else {
        covers = []
        for (let r = 0; r < coversSnap.items.length; r++) {
          const region = readRegion(coversSnap.items[r], [...cPath, r], out)
          if (region) covers.push(region)
        }
      }
    }
  }
  let hang: Ring[] | undefined
  if (rec.hang !== undefined) {
    const hPath = [...path, 'hang']
    const hangSnap = snapArray(rec.hang, MAX_RINGS)
    if (hangSnap.kind !== 'ok') {
      out.push(
        err(
          `${nameOf(hPath)} must be a list of up to ${MAX_RINGS} rings, got ${hangSnap.kind === 'sparse' ? 'a sparse array' : got(rec.hang)}`,
          hPath,
          'hang',
        ),
      )
    } else {
      hang = []
      for (let r = 0; r < hangSnap.items.length; r++) {
        const ring = readRing(hangSnap.items[r], [...hPath, r], out)
        if (!ring) continue
        if (hang.length > 0 && ring.level <= hang.at(-1)!.level + 1e-4) {
          out.push(
            err(
              `${nameOf([...hPath, r, 'level'])} (${ring.level}) must be strictly greater than ${nameOf([...hPath, r - 1, 'level'])} (${hang.at(-1)!.level}): rings go from top to bottom without duplicates`,
              [...hPath, r, 'level'],
              'level',
            ),
          )
        }
        hang.push(ring)
      }
    }
  }
  let tail: boolean | undefined
  if (rec.tail !== undefined) {
    if (typeof rec.tail !== 'boolean') {
      out.push(
        err(`${nameOf([...path, 'tail'])} must be true or false, got ${got(rec.tail)}`, [...path, 'tail'], 'tail'),
      )
    } else {
      tail = rec.tail
    }
  }
  return {
    type: 'cut',
    ...stuff,
    from,
    out: cutOut,
    ...(neck && { neck }),
    ...(ease && { ease }),
    ...(smooth !== undefined && { smooth }),
    ...(rim !== undefined && { rim }),
    ...(covers !== undefined && { covers }),
    ...(hang && { hang }),
    ...(tail !== undefined && { tail }),
  }
}

function readSole(rec: Record<string, unknown>, path: Path, out: Problem[]): Sole {
  checkKeys(rec, SOLE_KEYS, path, out)
  const stuff = readStuff(rec, path, out)
  const side = rec.side
  if (!SIDE_WORDS.includes(side as never)) {
    out.push(err(`${nameOf([...path, 'side'])} must be "left" or "right", got ${got(side)}`, [...path, 'side'], 'side'))
  }
  const height = readNumber(rec.height, 0, 0.15, [...path, 'height'], out, 'a number from 0 to 0.15 (metres)') ?? 0
  const welt =
    readNumber(rec.welt, 0.002, 0.15, [...path, 'welt'], out, 'a number from 0.002 to 0.15 (metres)') ?? 0.002
  const soleOut = readNumber(rec.out, 0, 0.05, [...path, 'out'], out, 'a number from 0 to 0.05 (metres)') ?? 0
  const edge = readNumber(rec.edge, 0, 0.05, [...path, 'edge'], out, 'a number from 0 to 0.05 (metres)') ?? 0
  let closed: boolean | undefined
  if (rec.closed !== undefined) {
    if (typeof rec.closed !== 'boolean') {
      out.push(
        err(
          `${nameOf([...path, 'closed'])} must be true or false, got ${got(rec.closed)}`,
          [...path, 'closed'],
          'closed',
        ),
      )
    } else {
      closed = rec.closed
    }
  }
  return {
    type: 'sole',
    ...stuff,
    side: (SIDE_WORDS.includes(side as never) ? side : 'left') as Side,
    height,
    welt,
    out: soleOut,
    edge,
    ...(closed !== undefined && { closed }),
  }
}

function readSolid(rec: Record<string, unknown>, path: Path, out: Problem[]): Solid {
  checkKeys(rec, SOLID_KEYS, path, out)
  const stuff = readStuff(rec, path, out)
  const shapePath = [...path, 'shape']
  let shape: Solid['shape'] = { disc: 0.01 }
  if (!isRecord(rec.shape)) {
    out.push(
      err(
        `${nameOf(shapePath)} must be { disc: number } or { box: [w, h, d] }, got ${got(rec.shape)}`,
        shapePath,
        'shape',
      ),
    )
  } else {
    const sh = snapRecord(rec.shape)
    if ('disc' in sh && !('box' in sh)) {
      checkKeys(sh, ['disc'], shapePath, out)
      const disc = readNumber(sh.disc, 0.001, 0.15, [...shapePath, 'disc'], out, 'a number from 0.001 to 0.15 (metres)')
      if (disc !== undefined) shape = { disc }
    } else if ('box' in sh && !('disc' in sh)) {
      checkKeys(sh, ['box'], shapePath, out)
      const boxSnap = snapArray(sh.box, 3)
      if (boxSnap.kind !== 'ok' || boxSnap.items.length !== 3) {
        out.push(
          err(
            `${nameOf([...shapePath, 'box'])} must be [width, height, depth], each 0.001 to 0.25 m, got ${boxSnap.kind === 'sparse' ? 'a sparse array' : got(sh.box)}`,
            [...shapePath, 'box'],
            'box',
          ),
        )
      } else {
        const dims: number[] = []
        let ok = true
        for (let k = 0; k < 3; k++) {
          const d = boxSnap.items[k]
          if (!finite(d, 0.001, 0.25)) ok = false
          else dims.push(d)
        }
        if (!ok) {
          out.push(
            err(
              `${nameOf([...shapePath, 'box'])} must be [width, height, depth], each 0.001 to 0.25 m, got ${got(boxSnap.items)}`,
              [...shapePath, 'box'],
              'box',
            ),
          )
        } else {
          shape = { box: [dims[0]!, dims[1]!, dims[2]!] }
        }
      }
    } else {
      out.push(
        err(
          `${nameOf(shapePath)} must have either disc or box (not both or neither), got ${got(rec.shape)}`,
          shapePath,
          'shape',
        ),
      )
    }
  }
  const atPath = [...path, 'at']
  let at: Solid['at'] = { limb: 'torso', along: 0, around: 0 }
  if (!isRecord(rec.at)) {
    out.push(err(`${nameOf(atPath)} must be { limb, along, around, side? }, got ${got(rec.at)}`, atPath, 'at'))
  } else {
    const a = snapRecord(rec.at)
    checkKeys(a, AT_KEYS, atPath, out)
    if (!LIMB_WORDS.includes(a.limb as never)) {
      out.push(
        err(
          `${nameOf([...atPath, 'limb'])} must be one of ${LIMB_WORDS.map((w) => `"${w}"`).join(', ')}, got ${got(a.limb)}`,
          [...atPath, 'limb'],
          'limb',
        ),
      )
    }
    if (a.side !== undefined && !SIDE_WORDS.includes(a.side as never)) {
      out.push(
        err(
          `${nameOf([...atPath, 'side'])} must be "left" or "right", got ${got(a.side)}`,
          [...atPath, 'side'],
          'side',
        ),
      )
    }
    const along = readNumber(a.along, 0, 1, [...atPath, 'along'], out) ?? 0
    const around = readNumber(a.around, 0, 1, [...atPath, 'around'], out) ?? 0
    at = {
      limb: (LIMB_WORDS.includes(a.limb as never) ? a.limb : 'torso') as Region['limb'],
      ...(SIDE_WORDS.includes(a.side as never) && { side: a.side as Side }),
      along,
      around,
    }
  }
  const solidOut = readNumber(rec.out, 0, 0.08, [...path, 'out'], out, 'a number from 0 to 0.08 (metres)') ?? 0
  return {
    type: 'solid',
    ...stuff,
    shape,
    at,
    out: solidOut,
  }
}

/**
 * Validates and snapshots `Piece[]` returned by a `.wear.ts` program into fresh plain objects and dense arrays
 * (preventing TOCTOU mutable getters and sparse array holes). Never throws.
 */
export function readPieces(value: unknown): { pieces?: Piece[]; problems: Problem[] } {
  try {
    const snap = snapArray(value, MAX_PIECES)
    if (snap.kind === 'not-array') {
      return {
        problems: [
          err(
            `a garment program must return a list of pieces (Piece[]), like [{ type: "cut", color: "#3b4a5e", from: [{ limb: "torso", level: [0, 0.7] }], out: 0.005 }], got ${got(value)}`,
            [],
          ),
        ],
      }
    }
    if (snap.kind === 'too-long') {
      return {
        problems: [err(`too many pieces (${snap.length}): return at most ${MAX_PIECES} pieces for one garment`, [])],
      }
    }
    if (snap.kind === 'sparse') {
      return {
        problems: [err('pieces list must not contain empty/sparse slots: return a dense Piece[] array', [])],
      }
    }
    if (snap.items.length === 0) {
      return { problems: [err('pieces list is empty: return at least one cut, sole or solid piece', [])] }
    }
    const problems: Problem[] = []
    const pieces: Piece[] = []
    for (let i = 0; i < snap.items.length && problems.length < MOST_PROBLEMS; i++) {
      const rawPiece = snap.items[i]
      const path: Path = [i]
      if (!isRecord(rawPiece)) {
        problems.push(
          err(`pieces[${i}] must be a piece object with type "cut", "sole" or "solid", got ${got(rawPiece)}`, path),
        )
        continue
      }
      const rec = snapRecord(rawPiece)
      if (rec.type === 'cut') pieces.push(readCut(rec, path, problems))
      else if (rec.type === 'sole') pieces.push(readSole(rec, path, problems))
      else if (rec.type === 'solid') pieces.push(readSolid(rec, path, problems))
      else {
        const near = typeof rec.type === 'string' ? nearest(rec.type, PIECE_TYPES) : undefined
        const hint = near ? `; did you mean "${near}"?` : ''
        problems.push(
          err(`pieces[${i}].type must be "cut", "sole" or "solid"${hint}, got ${got(rec.type)}`, [i, 'type'], 'type'),
        )
      }
    }
    if (problems.length) return { problems: problems.slice(0, MOST_PROBLEMS) }
    return { pieces, problems: [] }
  } catch (error) {
    return { problems: [err(`the pieces can not be read: ${reasonOf(error)}`, [])] }
  }
}

/**
 * Checks a `Piece[]` returned by a `.wear.ts` program. Never throws, even on cyclic objects, hostile getters or
 * revoked proxies: every problem says what is wrong and what to write instead.
 */
export function checkPieces(value: unknown): Problem[] {
  return readPieces(value).problems
}
