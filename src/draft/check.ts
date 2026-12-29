/** What is wrong with a figure as data, with the place in it and what to write instead. */
import { JOINTS, SHAPES } from '../model/names.js'
import { nearest } from '../person/find.js'
import { nameOf, type Problem } from '../person/problem.js'
import { boolean, color, got, isRecord, MEASURE_NAMES, metres, oneOf, type Test } from '../person/shapes.js'
import { MATERIAL_KINDS } from '../figure/pack.js'
import { lengthsOf } from './joints.js'
import { Trunk } from './surfaces.js'
import type { Curve, Draft, Form, FormKind } from './types.js'

type Path = Problem['path']
type Check = (value: unknown, path: Path) => Problem[]
type Fields = Record<string, Check>

const error = (message: string, path: Path): Problem => {
  const last = path.at(-1)
  return { message, severity: 'error', path, ...(typeof last === 'string' && { field: last }) }
}
const wrong = (path: Path, what: string, value: unknown) =>
  error(`${nameOf(path)} must be ${what}, got ${got(value)}`, path)

// ── Values ──────────────────────────────────────────────────────────────────

const by =
  (test: Test): Check =>
  (value, path) => {
    const what = test(value)
    if (!what) return []
    return [error(test.mistake?.(nameOf(path), value) ?? `${nameOf(path)} must be ${what}, got ${got(value)}`, path)]
  }
const inside = (v: unknown, low: number, high: number) => typeof v === 'number' && v >= low && v <= high
const number =
  (low: number, high: number, what = ''): Check =>
  (value, path) =>
    inside(value, low, high) ? [] : [wrong(path, `a number from ${low} to ${high}${what && ` (${what})`}`, value)]
/** So many numbers, all within the same bounds. */
const numbers =
  (names: string, low: number, high: number, what: string): Check =>
  (value, path) => {
    const count = names.split(', ').length
    const fine = Array.isArray(value) && value.length === count && value.every((one) => inside(one, low, high))
    return fine ? [] : [wrong(path, `[${names}], each from ${low} to ${high} (${what})`, value)]
  }

/** Nothing of a figure is further away: a place beyond is one in centimetres. */
const FAR = 4
const place = numbers('x, y, z', -FAR, FAR, 'metres: left, up, front')
const size = numbers('x, y, z', 0, FAR, 'metres from edge to edge')
const turn = numbers('x, y, z', -360, 360, 'degrees')
const length = by(metres(0, FAR))
const facePoint = numbers('x, y', -1.5, 1.5, 'from the middle of the head: 1 is the crown, -1 the chin')
const faceSize = numbers('wide, tall', 0, 2, 'the head is 2 tall')
const ofFace = number(0, 2, 'the head is 2 tall')
const tone = by(color)
const joint = by(oneOf(JOINTS))

const list =
  (one: Check, low: number, high: number, what: string): Check =>
  (value, path) => {
    if (!Array.isArray(value) || value.length < low || value.length > high) {
      const has = Array.isArray(value) ? `a list of ${value.length}` : got(value)
      return [error(`${nameOf(path)} must be a list of ${low} to ${high} ${what}, got ${has}`, path)]
    }
    return value.flatMap((item, i) => one(item, [...path, i]))
  }

const curveOf = (one: Check): Check => {
  const pair: Check = (value, path) => {
    if (!Array.isArray(value) || value.length !== 2 || !inside(value[0], -360, 360)) {
      return [wrong(path, 'a point [at, value]', value)]
    }
    return one(value[1], [...path, 1])
  }
  const points: Check = (value, path) => {
    const found = list(pair, 1, 400, 'points [at, value]')(value, path)
    if (found.length) return found
    const at = (value as [number, unknown][]).findIndex(([x], i, all) => i > 0 && x <= all[i - 1]![0])
    if (at < 0) return []
    return [
      error(`${nameOf(path)} goes from low to high, but its point ${at} is not after the one before`, [...path, at]),
    ]
  }
  return (value, path) => {
    if (typeof value === 'number') return one(value, path)
    if (isRecord(value)) return object({ eased: points }, ['eased'], '{ eased: [[0, 0.1], [1, 0.05]] }')(value, path)
    if (Array.isArray(value)) return points(value, path)
    return [wrong(path, 'a number, points like [[0, 0.1], [1, 0.05]], or { eased: [those points] }', value)]
  }
}

/** Fields of its own, each known. */
function object(fields: Fields, needed: readonly string[], like: string): Check {
  return (value, path) => {
    const name = nameOf(path)
    if (!isRecord(value)) return [error(`${name || 'a draft'} must be fields like ${like}, got ${got(value)}`, path)]
    const names = Object.keys(fields)
    const unknown = Object.keys(value)
      .filter((key) => !Object.hasOwn(fields, key))
      .map((key) => {
        const near = nearest(key, names)
        const instead = near ? `did you mean "${near}"?` : `there are ${names.join(', ')}`
        return error(`${name ? `${name}: ` : ''}no field is called "${key}"; ${instead}`, [...path, key])
      })
    const missing = needed
      .filter((key) => value[key] === undefined)
      .map((key) => error(`${name || 'a draft'} needs ${key}: write fields like ${like}`, path))
    const bad = names.flatMap((key) => (value[key] === undefined ? [] : fields[key]!(value[key], [...path, key])))
    return [...unknown, ...missing, ...bad]
  }
}

/** Names with something for each. */
const named =
  (names: readonly string[], one: Check, what: string): Check =>
  (value, path) => {
    if (!isRecord(value) || !Object.keys(value).length) return [wrong(path, what, value)]
    return Object.entries(value).flatMap(([key, item]) => {
      if (names.includes(key)) return one(item, [...path, key])
      const near = nearest(key, names)
      return [error(`${nameOf(path)}: there is no "${key}"${near ? `; did you mean "${near}"?` : ''}`, [...path, key])]
    })
  }

const share = number(0, 1, 'a share')
const joints: Check = (value, path) =>
  typeof value === 'string'
    ? joint(value, path)
    : named(
        JOINTS,
        number(0.001, 1, 'a share'),
        'a joint like "head", or several with their shares like { head: 0.3, spine_3: 0.7 }',
      )(value, path)
const stop: Check = (value, path) =>
  Array.isArray(value) && value.length === 2 && inside(value[0], -FAR, FAR)
    ? joints(value[1], [...path, 1])
    : [wrong(path, 'a stop [place, joint]', value)]
const on: Check = (value, path) => {
  if (value === 'trunk' || value === 'cloth') return []
  if (!isRecord(value) || !('stops' in value || 'axis' in value)) return joints(value, path)
  const stops = { axis: by(oneOf(['x', 'y', 'z'])), stops: list(stop, 1, 16, 'stops [place, joint]') }
  return object(
    stops,
    ['axis', 'stops'],
    '{ axis: "y", stops: [[0, "left_hand"], [0.1, "left_hand_index_1"]] }',
  )(value, path)
}
const base: Check = (value, path) =>
  typeof value === 'string'
    ? joint(value, path)
    : object(
        {
          turn: number(-360, 360, 'degrees to the left of the front'),
          high: number(-1, 1),
          over: number(-1, 1, 'metres'),
        },
        ['turn', 'high'],
        '{ turn: 180, high: 0.5 }, a place on the head, or a joint like "left_hand"',
      )(value, path)
const moves = named(
  SHAPES,
  object({ by: place, size: numbers('x, y, z', 0, 10, 'factors'), turn }, [], '{ by: [0, 0.01, 0] }'),
  'face shapes with what they do, like { jaw_drop: { by: [0, -0.02, 0] } }',
)

// ── The kinds of forms ──────────────────────────────────────────────────────

const thickness = curveOf(length)
const shared = { kind: () => [], color: tone, on, moves } satisfies Fields
const flag = by(boolean)
const sides = number(3, 64)
const ring = object(
  { at: place, wide: length, deep: length, tip: number(-360, 360, 'degrees') },
  ['at', 'wide', 'deep'],
  '{ at: [0, 0.1, 0], wide: 0.1, deep: 0.08 }',
)
const solid = { ...shared, base, both: flag, at: place, size, turn }
const point = numbers('x, y', -FAR, FAR, 'left and up')

interface Kind {
  fields: Fields
  needed: readonly string[]
  like: string
}
const KINDS: Record<FormKind, Kind> = {
  rings: {
    fields: {
      ...{ ...shared, base, both: flag, sides, square: number(0, 0.4) },
      rings: list(ring, 2, 100, 'rings { at, wide, deep }'),
    },
    needed: ['rings', 'color'],
    like: '{ kind: "rings", color: "#4a3b32", rings: [{ at: [0, 0, 0], wide: 0.1, deep: 0.1 }, …] }',
  },
  ball: {
    fields: { ...solid, sides },
    needed: ['size', 'color'],
    like: '{ kind: "ball", color: "#d9a07e", base: "left_hand", size: [0.08, 0.1, 0.08] }',
  },
  box: {
    fields: { ...solid, round: length },
    needed: ['size', 'color'],
    like: '{ kind: "box", color: "#3b4a5e", base: "left_leg", at: [0, -0.2, 0], size: [0.12, 0.4, 0.12] }',
  },
  tube: {
    fields: {
      ...{
        kind: shared.kind,
        color: tone,
        moves,
        both: flag,
        sides,
        thick: thickness,
        from: share,
        to: share,
        round: flag,
      },
      joints: list(joint, 2, 8, 'joints, one after the other'),
    },
    needed: ['joints', 'thick', 'color'],
    like: '{ kind: "tube", color: "#d9a07e", joints: ["left_arm", "left_elbow", "left_hand"], thick: 0.06 }',
  },
  cloth: {
    fields: { ...shared, from: length, to: length, out: thickness, gap: number(0, 180, 'degrees'), closed: flag },
    needed: ['from', 'to', 'out', 'color'],
    like: '{ kind: "cloth", color: "#c8553d", from: 1, to: 0.6, out: 0.02 }',
  },
  flat: {
    fields: {
      ...{ ...shared, both: flag, lies: by(oneOf(['trunk', 'face'])), out: thickness, over: number(0, 1), at: point },
      ...{ corners: list(point, 4, 4, 'corners [x, y]'), size: numbers('wide, tall', 0, FAR, 'edge to edge') },
    },
    needed: ['lies', 'color'],
    like: '{ kind: "flat", color: "#1c1c1c", lies: "trunk", at: [0, 0.8], size: [0.03, 0.03] }',
  },
  cap: {
    fields: {
      ...{ ...shared, line: curveOf(number(-6, 1, '1 the crown, -1 the chin')), hangs: number(-1, 1) },
      thick: (value, path) =>
        typeof value === 'number'
          ? ofFace(value, path)
          : list(
              (row, at) =>
                Array.isArray(row) && row.length === 2 && inside(row[0], -6, 1)
                  ? curveOf(ofFace)(row[1], [...at, 1])
                  : [wrong(at, 'a row [height, thickness]', row)],
              ...([1, 16, 'rows [height, thickness]'] as const),
            )(value, path),
    },
    needed: ['line', 'thick', 'color'],
    like: '{ kind: "cap", color: "#4a3324", line: [[0, 0.5], [90, 0], [180, -0.4]], thick: 0.1 }',
  },
}
const KIND_NAMES = Object.keys(KINDS) as FormKind[]
const kindTest = oneOf(KIND_NAMES, {
  sphere: 'ball',
  cube: 'box',
  cylinder: 'tube',
  limb: 'tube',
  hair: 'cap',
  patch: 'flat',
})

const form: Check = (value, path) => {
  if (!isRecord(value)) return [wrong(path, `a form like ${KINDS.ball.like}`, value)]
  const kind = by(kindTest)(value.kind, [...path, 'kind'])
  if (kind.length) return kind
  const { fields, needed, like } = KINDS[value.kind as FormKind]
  return object(fields, needed, like)(value, path)
}

// ── The whole ───────────────────────────────────────────────────────────────

const eyes = object(
  {
    ...{ at: facePoint, size: faceSize, tilt: number(-1, 1), color: tone, white: tone, rim: tone, iris: tone },
    ...{ lids: tone, lash: tone },
  },
  ['at', 'size'],
  '{ at: [0.3, 0.05], size: [0.1, 0.16], color: "#1c1c1c" }',
)
const face = object(
  {
    eyes,
    brows: object(
      { at: facePoint, size: faceSize, tilt: number(-1, 1), color: tone },
      ['at', 'size', 'color'],
      '{ at: [0.3, 0.35], size: [0.35, 0.06], color: "#4a3324" }',
    ),
    nose: object(
      { y: number(-1, 1), wide: ofFace, long: ofFace, deep: ofFace, color: tone },
      ['y', 'wide', 'long', 'deep', 'color'],
      '{ y: -0.1, wide: 0.17, long: 0.26, deep: 0.26, color: "#c08a6c" }',
    ),
    mouth: object(
      { y: number(-1, 1), wide: ofFace, lips: number(0, 0.5), color: tone, inside: tone, teeth: tone, tongue: tone },
      ['y', 'wide', 'lips', 'color'],
      '{ y: -0.5, wide: 0.5, lips: 0.03, color: "#7c2430" }',
    ),
  },
  [],
  '{ eyes: { … }, mouth: { … } }',
)
const bones = object(
  {
    ...{ hip: length, hipWidth: length, shoulder: length, shoulderWidth: length, arm: length, hand: length },
    ...{ ankle: length, foot: length, places: named(JOINTS, place, 'joints with places, like { hips: [0, 0.9, 0] }') },
  },
  [],
  '{ hip: 0.9, shoulder: 1.4 }',
)
const part = object(
  {
    name: (value, path) =>
      typeof value === 'string' && value.trim() ? [] : [wrong(path, 'a name like "hair"', value)],
    ...{ material: by(oneOf(MATERIAL_KINDS)), roughness: share, forms: list(form, 0, 300, 'forms') },
  },
  ['name', 'material', 'forms'],
  '{ name: "shirt", material: "cloth", forms: [ … ] }',
)
const draft = object(
  {
    id: (value, path) =>
      typeof value === 'string' && /^[a-z][a-z0-9-]*$/.test(value)
        ? []
        : [wrong(path, 'the name of the look with a number, like "puppet-1"', value)],
    ...{ height: by(metres(0.3, 3)), sole: by(metres(0, 0.5)), bones, face, parts: list(part, 1, 40, 'parts') },
    head: object(
      {
        ...{ kind: by(oneOf(['egg', 'box'])), middle: length, wide: length, tall: length, deep: length, round: length },
        ...{ cheeks: number(-0.1, 0.2), color: tone },
      },
      ['wide', 'tall', 'deep', 'color'],
      '{ wide: 0.3, tall: 0.3, deep: 0.25, color: "#d9a07e" }',
    ),
    trunk: object(
      {
        ...{ top: length, bottom: length, wide: thickness, deep: number(0.05, 5, 'a share of its width'), color: tone },
        round: numbers('top, bottom', 0, 1, 'metres'),
      },
      ['wide', 'color'],
      '{ wide: [[0.8, 0.3], [1.3, 0.35]], color: "#d9a07e" }',
    ),
    measures: named([...MEASURE_NAMES, 'seat'], by(metres(0, 3)), 'measures in metres, like { thigh: 0.5 }'),
  },
  ['id', 'height', 'head', 'parts'],
  '{ id: "block-1", height: 1.7, head: { … }, parts: [ … ] }',
)

/** Parts of the face that are drawn from `face`. */
const FACE_PARTS = ['eyes', 'lids', 'mouth', 'brows', 'lashes']
const isNothing = (curve: Curve) => curve === 0

/** What can only be said when every field is right by itself. */
function togetherErrors(given: Draft): Problem[] {
  const problems: Problem[] = []
  const lengths = lengthsOf(given)
  for (const [low, high] of [
    ['ankle', 'hip'],
    ['hip', 'shoulder'],
  ] as const) {
    if (lengths[low] < lengths[high]) continue
    const written = given.bones?.[low] === undefined ? high : low
    problems.push(
      error(
        `bones.${low} ${lengths[low]} is not below bones.${high} ${lengths[high]}: both are heights over the floor`,
        ['bones', written],
      ),
    )
  }
  if (given.trunk) {
    const { top, bottom } = new Trunk(given.trunk, lengths)
    if (top <= bottom) {
      problems.push(error(`the trunk goes from its top ${top} down to its bottom ${bottom}: swap them`, ['trunk']))
    }
  }
  for (const side of ['wide', 'tall', 'deep'] as const) {
    if (given.head[side] === 0)
      problems.push(error(`head.${side} is 0: the face lies on it, give it a size`, ['head', side]))
  }
  given.parts.forEach(({ name, forms }, p) => {
    const path = ['parts', p]
    if (FACE_PARTS.includes(name)) {
      problems.push(
        error(`${nameOf(path)} is called ${name}, a part that is made from face: take another name`, [...path, 'name']),
      )
    }
    const first = given.parts.findIndex((one) => one.name === name)
    if (first !== p) {
      problems.push(
        error(`parts[${first}] and ${nameOf(path)} are both called "${name}": put their forms in one`, [
          ...path,
          'name',
        ]),
      )
    }
    forms.forEach((one, f) => problems.push(...formErrors(one, [...path, 'forms', f], given)))
  })
  return problems
}

function formErrors(form: Form, path: Path, given: Draft): Problem[] {
  const name = nameOf(path)
  const say = (message: string, field?: string) => [error(`${name}: ${message}`, field ? [...path, field] : path)]
  if ((form.kind === 'cloth' || (form.kind === 'flat' && form.lies === 'trunk')) && !given.trunk) {
    const instead = form.kind === 'cloth' ? 'take rings or boxes' : 'take a thin box'
    return say(
      `${form.kind === 'cloth' ? 'cloth' : 'a flat piece'} lies on the trunk, and there is none: give the draft a trunk, or ${instead}`,
    )
  }
  if (form.kind === 'cloth' && form.from <= form.to) {
    return say(
      `it goes from its upper edge (from: ${form.from}) down to its lower one (to: ${form.to}): swap them`,
      'to',
    )
  }
  if (form.kind === 'tube') {
    const { from = 0, to = 1 } = form
    if (from >= to) return say(`it ends (to: ${to}) before it begins (from: ${from})`, 'to')
    const twice = form.joints.find((one, i) => form.joints.indexOf(one) !== i)
    if (twice) return say(`it goes to the joint ${twice} twice`, 'joints')
    if (isNothing(form.thick)) return say('it is 0 thick: give its diameter in metres', 'thick')
  }
  if (form.kind === 'flat') {
    const round = form.at !== undefined && form.size !== undefined
    if (round === (form.corners !== undefined)) {
      return say('a flat piece has either four corners, or at and size when it is round')
    }
  }
  return []
}

/**
 * What is wrong with a figure as data, before anything is built from it: every problem with the way to its place. Takes
 * what a program or a JSON reader handed over.
 *
 * Experimental, as the data itself.
 */
export function checkDraft(given: unknown): Problem[] {
  const errors = draft(given, [])
  return errors.length ? errors : togetherErrors(given as Draft)
}
