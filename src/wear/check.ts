/** Checks `Piece[]` returned by a `.wear.ts` program, with agent-friendly messages and strict size bounds. */
import { MATERIAL_KINDS } from '../figure/pack.js'
import { nearest } from '../person/find.js'
import { nameOf, type Problem, reasonOf } from '../person/problem.js'
import { color as colorTest, got, isRecord } from '../person/shapes.js'

/** Hard bounds so a garment program stays fast and within mesh budgets. */
export const MAX_PIECES = 64
export const MAX_REGIONS = 16
export const MAX_EASE = 16
export const MAX_RINGS = 48
export const MAX_PLEATS = 48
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

function checkNumber(
  value: unknown,
  low: number,
  high: number,
  path: Path,
  out: Problem[],
  what = `a number from ${low} to ${high}`,
  integer = false,
): void {
  const ok = finite(value, low, high) && (!integer || Number.isInteger(value))
  if (ok) return
  out.push(err(`${nameOf(path)} must be ${what}, got ${got(value)}`, path, `${path.at(-1)}`))
}

function checkRange(
  value: unknown,
  low: number,
  high: number,
  mode: 'asc' | 'wrap' | 'distinct',
  path: Path,
  out: Problem[],
): void {
  if (!Array.isArray(value) || value.length !== 2 || !finite(value[0], low, high) || !finite(value[1], low, high)) {
    out.push(
      err(
        `${nameOf(path)} must be [from, to] with two numbers from ${low} to ${high}, got ${got(value)}`,
        path,
        `${path.at(-1)}`,
      ),
    )
    return
  }
  if (mode === 'asc' && value[0] >= value[1]) {
    out.push(err(`${nameOf(path)} must have from < to, got ${got(value)}`, path, `${path.at(-1)}`))
  } else if (mode === 'distinct' && value[0] === value[1]) {
    out.push(err(`${nameOf(path)} must have from !== to, got ${got(value)}`, path, `${path.at(-1)}`))
  }
}

function checkRegion(value: unknown, path: Path, out: Problem[], allowReversed = false): void {
  if (!isRecord(value)) {
    out.push(err(`${nameOf(path)} must be a region like { limb: "torso", level: [0, 0.8] }, got ${got(value)}`, path))
    return
  }
  checkKeys(value, REGION_KEYS, path, out)
  if (!LIMB_WORDS.includes(value.limb as never)) {
    const near = typeof value.limb === 'string' ? nearest(value.limb, LIMB_WORDS) : undefined
    const hint = near ? `; did you mean "${near}"?` : ''
    out.push(
      err(
        `${nameOf([...path, 'limb'])} must be one of ${LIMB_WORDS.map((w) => `"${w}"`).join(', ')}${hint}, got ${got(value.limb)}`,
        [...path, 'limb'],
        'limb',
      ),
    )
  }
  if (value.side !== undefined && !SIDE_WORDS.includes(value.side as never)) {
    out.push(
      err(`${nameOf([...path, 'side'])} must be "left" or "right", got ${got(value.side)}`, [...path, 'side'], 'side'),
    )
  }
  const order = allowReversed ? 'distinct' : 'asc'
  if (value.along !== undefined) checkRange(value.along, 0, 1, order, [...path, 'along'], out)
  if (value.level !== undefined) checkRange(value.level, 0, 9, order, [...path, 'level'], out)
  if (value.around !== undefined) checkRange(value.around, 0, 1, 'wrap', [...path, 'around'], out)
  if (value.height !== undefined) checkRange(value.height, 0, 9, order, [...path, 'height'], out)
}

function checkNeckline(value: unknown, path: Path, out: Problem[]): void {
  if (!isRecord(value)) {
    out.push(err(`${nameOf(path)} must be a neckline like { wide: 1.45, forward: 0.45 }, got ${got(value)}`, path))
    return
  }
  checkKeys(value, NECK_KEYS, path, out)
  if (value.wide !== undefined) checkNumber(value.wide, 0.1, 4, [...path, 'wide'], out)
  if (value.forward !== undefined) checkNumber(value.forward, -2, 3, [...path, 'forward'], out)
  if (value.aspect !== undefined) checkNumber(value.aspect, 0.3, 3, [...path, 'aspect'], out)
  if (value.drop !== undefined) checkNumber(value.drop, 0, 3, [...path, 'drop'], out)
  if (value.back !== undefined) checkNumber(value.back, -2, 2, [...path, 'back'], out)
  if (value.front !== undefined) checkNumber(value.front, -2, 2, [...path, 'front'], out)
  if (value.v !== undefined) checkNumber(value.v, 0, 4, [...path, 'v'], out)
  if (value.band !== undefined) checkNumber(value.band, 0.05, 2, [...path, 'band'], out)
  if (value.square !== undefined) {
    const sq = value.square
    const sqPath = [...path, 'square']
    if (!isRecord(sq)) {
      out.push(
        err(`${nameOf(sqPath)} must be { wide, deep } like { wide: 1.5, deep: 0.8 }, got ${got(sq)}`, sqPath, 'square'),
      )
    } else {
      checkKeys(sq, ['wide', 'deep'], sqPath, out)
      checkNumber(sq.wide, 0.3, 3.5, [...sqPath, 'wide'], out)
      checkNumber(sq.deep, 0.1, 3, [...sqPath, 'deep'], out)
    }
  }
}

function checkRing(value: unknown, path: Path, out: Problem[]): void {
  if (!isRecord(value)) {
    out.push(err(`${nameOf(path)} must be a ring like { level: 1.2, out: 0.04 }, got ${got(value)}`, path))
    return
  }
  checkKeys(value, RING_KEYS, path, out)
  checkNumber(value.level, 0, 4, [...path, 'level'], out)
  checkNumber(value.out, 0, 0.5, [...path, 'out'], out, 'a number from 0 to 0.5 (metres)')
  if (value.spread !== undefined)
    checkNumber(value.spread, 0, 0.5, [...path, 'spread'], out, 'a number from 0 to 0.5 (metres)')
  if (value.pleats !== undefined) {
    const p = value.pleats
    const pPath = [...path, 'pleats']
    if (!isRecord(p)) {
      out.push(
        err(
          `${nameOf(pPath)} must be { count, depth, sharp? } like { count: 16, depth: 0.015 }, got ${got(p)}`,
          pPath,
          'pleats',
        ),
      )
    } else {
      checkKeys(p, PLEAT_KEYS, pPath, out)
      checkNumber(p.count, 1, MAX_PLEATS, [...pPath, 'count'], out, `an integer from 1 to ${MAX_PLEATS}`, true)
      checkNumber(p.depth, 0, 0.08, [...pPath, 'depth'], out, 'a number from 0 to 0.08 (metres)')
      if (p.sharp !== undefined) checkNumber(p.sharp, 0, 1, [...pPath, 'sharp'], out)
    }
  }
}

function checkStuff(piece: Record<string, unknown>, path: Path, out: Problem[]): void {
  const colErr = colorTest(piece.color)
  if (colErr) {
    const colPath = [...path, 'color']
    out.push(
      err(
        colorTest.mistake?.(nameOf(colPath), piece.color) ??
          `${nameOf(colPath)} must be ${colErr}, got ${got(piece.color)}`,
        colPath,
        'color',
      ),
    )
  }
  if (piece.material !== undefined && !MATERIAL_KINDS.includes(piece.material as never)) {
    const matPath = [...path, 'material']
    out.push(
      err(
        `${nameOf(matPath)} must be one of ${MATERIAL_KINDS.map((m) => `"${m}"`).join(', ')}, got ${got(piece.material)}`,
        matPath,
        'material',
      ),
    )
  }
  if (piece.falls !== undefined) {
    const f = piece.falls
    const fPath = [...path, 'falls']
    if (!isRecord(f)) {
      out.push(err(`${nameOf(fPath)} must be { share, until? } like { share: 1 }, got ${got(f)}`, fPath, 'falls'))
    } else {
      checkKeys(f, FALLS_KEYS, fPath, out)
      checkNumber(f.share, 0, 1, [...fPath, 'share'], out)
      if (f.until !== undefined) checkNumber(f.until, 0, 2, [...fPath, 'until'], out)
    }
  }
}

function checkCut(piece: Record<string, unknown>, path: Path, out: Problem[]): void {
  checkKeys(piece, CUT_KEYS, path, out)
  checkStuff(piece, path, out)
  const fromPath = [...path, 'from']
  if (!Array.isArray(piece.from) || piece.from.length === 0 || piece.from.length > MAX_REGIONS) {
    out.push(
      err(
        `${nameOf(fromPath)} must be a list of 1 to ${MAX_REGIONS} regions, got ${got(piece.from)}`,
        fromPath,
        'from',
      ),
    )
  } else {
    piece.from.forEach((region, r) => checkRegion(region, [...fromPath, r], out))
  }
  checkNumber(piece.out, 0, 0.15, [...path, 'out'], out, 'a number from 0 to 0.15 (metres)')
  if (piece.neck !== undefined) checkNeckline(piece.neck, [...path, 'neck'], out)
  if (piece.ease !== undefined) {
    const ePath = [...path, 'ease']
    if (!Array.isArray(piece.ease) || piece.ease.length > MAX_EASE) {
      out.push(
        err(`${nameOf(ePath)} must be a list of up to ${MAX_EASE} ease entries, got ${got(piece.ease)}`, ePath, 'ease'),
      )
    } else {
      piece.ease.forEach((entry, i) => {
        const entryPath = [...ePath, i]
        if (!isRecord(entry)) {
          out.push(err(`${nameOf(entryPath)} must be { in: Region, out: number }, got ${got(entry)}`, entryPath))
          return
        }
        checkKeys(entry, ['in', 'out'], entryPath, out)
        checkRegion(entry.in, [...entryPath, 'in'], out, true)
        checkNumber(entry.out, 0, 0.3, [...entryPath, 'out'], out, 'a number from 0 to 0.3 (metres)')
      })
    }
  }
  if (piece.smooth !== undefined)
    checkNumber(piece.smooth, 0, 60, [...path, 'smooth'], out, 'an integer from 0 to 60', true)
  if (piece.rim !== undefined)
    checkNumber(piece.rim, 0, 0.04, [...path, 'rim'], out, 'a number from 0 to 0.04 (metres)')
  if (piece.covers !== undefined && piece.covers !== 'all') {
    const cPath = [...path, 'covers']
    if (!Array.isArray(piece.covers) || piece.covers.length > MAX_REGIONS) {
      out.push(
        err(
          `${nameOf(cPath)} must be "all" or a list of up to ${MAX_REGIONS} regions, got ${got(piece.covers)}`,
          cPath,
          'covers',
        ),
      )
    } else {
      piece.covers.forEach((region, r) => checkRegion(region, [...cPath, r], out))
    }
  }
  if (piece.hang !== undefined) {
    const hPath = [...path, 'hang']
    if (!Array.isArray(piece.hang) || piece.hang.length > MAX_RINGS) {
      out.push(
        err(`${nameOf(hPath)} must be a list of up to ${MAX_RINGS} rings, got ${got(piece.hang)}`, hPath, 'hang'),
      )
    } else {
      piece.hang.forEach((ring, r) => checkRing(ring, [...hPath, r], out))
    }
  }
  if (piece.tail !== undefined && typeof piece.tail !== 'boolean') {
    out.push(
      err(`${nameOf([...path, 'tail'])} must be true or false, got ${got(piece.tail)}`, [...path, 'tail'], 'tail'),
    )
  }
}

function checkSole(piece: Record<string, unknown>, path: Path, out: Problem[]): void {
  checkKeys(piece, SOLE_KEYS, path, out)
  checkStuff(piece, path, out)
  if (!SIDE_WORDS.includes(piece.side as never)) {
    out.push(
      err(`${nameOf([...path, 'side'])} must be "left" or "right", got ${got(piece.side)}`, [...path, 'side'], 'side'),
    )
  }
  checkNumber(piece.height, 0, 0.15, [...path, 'height'], out, 'a number from 0 to 0.15 (metres)')
  checkNumber(piece.welt, 0, 0.15, [...path, 'welt'], out, 'a number from 0 to 0.15 (metres)')
  checkNumber(piece.out, 0, 0.05, [...path, 'out'], out, 'a number from 0 to 0.05 (metres)')
  checkNumber(piece.edge, 0, 0.05, [...path, 'edge'], out, 'a number from 0 to 0.05 (metres)')
  if (piece.closed !== undefined && typeof piece.closed !== 'boolean') {
    out.push(
      err(
        `${nameOf([...path, 'closed'])} must be true or false, got ${got(piece.closed)}`,
        [...path, 'closed'],
        'closed',
      ),
    )
  }
}

function checkSolid(piece: Record<string, unknown>, path: Path, out: Problem[]): void {
  checkKeys(piece, SOLID_KEYS, path, out)
  checkStuff(piece, path, out)
  const shapePath = [...path, 'shape']
  if (!isRecord(piece.shape)) {
    out.push(
      err(
        `${nameOf(shapePath)} must be { disc: number } or { box: [w, h, d] }, got ${got(piece.shape)}`,
        shapePath,
        'shape',
      ),
    )
  } else if ('disc' in piece.shape && !('box' in piece.shape)) {
    checkKeys(piece.shape, ['disc'], shapePath, out)
    checkNumber(piece.shape.disc, 0.001, 0.15, [...shapePath, 'disc'], out, 'a number from 0.001 to 0.15 (metres)')
  } else if ('box' in piece.shape && !('disc' in piece.shape)) {
    checkKeys(piece.shape, ['box'], shapePath, out)
    const box = piece.shape.box
    if (!Array.isArray(box) || box.length !== 3 || !box.every((n) => finite(n, 0.001, 0.25))) {
      out.push(
        err(
          `${nameOf([...shapePath, 'box'])} must be [width, height, depth], each 0.001 to 0.25 m, got ${got(box)}`,
          [...shapePath, 'box'],
          'box',
        ),
      )
    }
  } else {
    out.push(
      err(
        `${nameOf(shapePath)} must have either disc or box (not both or neither), got ${got(piece.shape)}`,
        shapePath,
        'shape',
      ),
    )
  }
  const atPath = [...path, 'at']
  if (!isRecord(piece.at)) {
    out.push(err(`${nameOf(atPath)} must be { limb, along, around, side? }, got ${got(piece.at)}`, atPath, 'at'))
  } else {
    checkKeys(piece.at, AT_KEYS, atPath, out)
    if (!LIMB_WORDS.includes(piece.at.limb as never)) {
      out.push(
        err(
          `${nameOf([...atPath, 'limb'])} must be one of ${LIMB_WORDS.map((w) => `"${w}"`).join(', ')}, got ${got(piece.at.limb)}`,
          [...atPath, 'limb'],
          'limb',
        ),
      )
    }
    if (piece.at.side !== undefined && !SIDE_WORDS.includes(piece.at.side as never)) {
      out.push(
        err(
          `${nameOf([...atPath, 'side'])} must be "left" or "right", got ${got(piece.at.side)}`,
          [...atPath, 'side'],
          'side',
        ),
      )
    }
    checkNumber(piece.at.along, 0, 1, [...atPath, 'along'], out)
    checkNumber(piece.at.around, 0, 1, [...atPath, 'around'], out)
  }
  checkNumber(piece.out, 0, 0.08, [...path, 'out'], out, 'a number from 0 to 0.08 (metres)')
}

/**
 * Checks a `Piece[]` returned by a `.wear.ts` program. Never throws, even on cyclic objects, hostile getters or
 * revoked proxies: every problem says what is wrong and what to write instead.
 */
export function checkPieces(value: unknown): Problem[] {
  try {
    if (!Array.isArray(value)) {
      return [
        err(
          `a garment program must return a list of pieces (Piece[]), like [{ type: "cut", color: "#3b4a5e", from: [{ limb: "torso", level: [0, 0.7] }], out: 0.005 }], got ${got(value)}`,
          [],
        ),
      ]
    }
    if (value.length === 0) {
      return [err('pieces list is empty: return at least one cut, sole or solid piece', [])]
    }
    if (value.length > MAX_PIECES) {
      return [err(`too many pieces (${value.length}): return at most ${MAX_PIECES} pieces for one garment`, [])]
    }
    const problems: Problem[] = []
    for (let i = 0; i < value.length && problems.length < MOST_PROBLEMS; i++) {
      const piece = value[i]
      const path: Path = [i]
      if (!isRecord(piece)) {
        problems.push(
          err(`pieces[${i}] must be a piece object with type "cut", "sole" or "solid", got ${got(piece)}`, path),
        )
        continue
      }
      if (piece.type === 'cut') checkCut(piece, path, problems)
      else if (piece.type === 'sole') checkSole(piece, path, problems)
      else if (piece.type === 'solid') checkSolid(piece, path, problems)
      else {
        const near = typeof piece.type === 'string' ? nearest(piece.type, PIECE_TYPES) : undefined
        const hint = near ? `; did you mean "${near}"?` : ''
        problems.push(
          err(`pieces[${i}].type must be "cut", "sole" or "solid"${hint}, got ${got(piece.type)}`, [i, 'type'], 'type'),
        )
      }
    }
    return problems.slice(0, MOST_PROBLEMS)
  } catch (error) {
    return [err(`the pieces can not be read: ${reasonOf(error)}`, [])]
  }
}
