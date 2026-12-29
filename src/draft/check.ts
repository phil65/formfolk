/** What is wrong with a figure as data, with the place in it and what to write instead. */
import { ACTED_SHAPES } from '../act/shapes.js'
import { JOINTS, SHAPES } from '../model/names.js'
import { nearest } from '../person/find.js'
import { nameOf, type Problem, reasonOf } from '../person/problem.js'
import { asked, grouped, lookedThrough } from './told.js'
import { boolean, color, got, isRecord, MEASURE_NAMES, metres, oneOf, type Test } from '../person/shapes.js'
import { MATERIAL_KINDS } from '../figure/pack.js'
import { measureRange } from '../figure/check.js'
import { sub, length as far } from '../figure/math.js'
import type { JointName } from '../figure/types.js'
import { countOf, MOST_MOVED, MOST_VERTICES } from './count.js'
import { type Body, bodyOf } from './forms.js'
import { across, lengthsOf } from './joints.js'
import { placesOf } from './line.js'
import { plainMeasures } from './measures.js'
import { mirrored } from './mirror.js'
import { Trunk } from './surfaces.js'
import { pointsOf } from './tools.js'
import type { BoxForm, Curve, Draft, Form, FormKind } from './types.js'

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
const whole =
  (low: number, high: number): Check =>
  (value, path) =>
    inside(value, low, high) && Number.isInteger(value)
      ? []
      : [wrong(path, `a whole number from ${low} to ${high}`, value)]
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
    // `Array.from`: a list with holes has nothing there, and `every` would pass over it.
    const fine =
      Array.isArray(value) && value.length === count && Array.from(value).every((one) => inside(one, low, high))
    return fine ? [] : [wrong(path, `[${names}], each from ${low} to ${high} (${what})`, value)]
  }

/** Nothing of a figure is further away: a place beyond is one in centimetres. */
const FAR = 4
const place = numbers('x, y, z', -FAR, FAR, 'metres: left, up, front')
/** Nothing is smaller: a millimetre. What is worked out from a size divides by it. */
const LEAST = 0.001
const size = numbers('x, y, z', LEAST, FAR, 'metres from edge to edge')
const turn = numbers('x, y, z', -360, 360, 'degrees')
const length = by(metres(0, FAR))
/** A length that has to be one, or a height a figure can have. */
const real = (low: number, high = 3) => by(metres(low, high))
const facePoint = numbers('x, y', -1.5, 1.5, 'from the middle of the head: 1 is the crown, -1 the chin')
const faceSize = numbers('wide, tall', 0.005, 2, 'the head is 2 tall')
const ofFace = number(0, 2, 'the head is 2 tall')
const inFace = number(0.005, 2, 'the head is 2 tall')
const tone = by(color)
const joint = by(oneOf(JOINTS))

const list =
  (one: Check, low: number, high: number, what: string): Check =>
  (value, path) => {
    if (!Array.isArray(value) || value.length < low || value.length > high) {
      const has = Array.isArray(value) ? `a list of ${value.length}` : got(value)
      return [error(`${nameOf(path)} must be a list of ${low} to ${high} ${what}, got ${has}`, path)]
    }
    return Array.from(value).flatMap((item, i) => one(item, [...path, i]))
  }

type Pairs = readonly (readonly [at: number, value: unknown])[]
/** Points of a curve, or rows: each after the one before. */
function inOrder(pairs: Pairs, path: Path, what: string): Problem[] {
  const at = pairs.findIndex(([x], i) => i > 0 && x <= pairs[i - 1]![0])
  if (at < 0) return []
  return [
    error(`${nameOf(path)} goes from low to high, but its ${what} ${at} is not after the one before`, [...path, at]),
  ]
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
    return inOrder(value as Pairs, path, 'point')
  }
  return (value, path) => {
    if (typeof value === 'number') return one(value, path)
    if (isRecord(value)) return object({ eased: points }, ['eased'], '{ eased: [[0, 0.1], [1, 0.05]] }')(value, path)
    if (Array.isArray(value)) return points(value, path)
    return [wrong(path, 'a number, points like [[0, 0.1], [1, 0.05]], or { eased: [those points] }', value)]
  }
}

/** So many names that nobody knows are said one by one. */
const MOST_UNKNOWN = 12
function unknownNames(names: readonly string[], path: Path, say: (name: string) => Problem): Problem[] {
  const said = names.slice(0, MOST_UNKNOWN).map(say)
  const more = names.length - said.length
  return more
    ? [...said, error(`${nameOf(path) || 'the draft'} has ${more} more names that are not known`, path)]
    : said
}

/** Fields of its own, each known. */
function object(fields: Fields, needed: readonly string[], like: string): Check {
  return (value, path) => {
    const name = nameOf(path)
    if (!isRecord(value)) return [error(`${name || 'a draft'} must be fields like ${like}, got ${got(value)}`, path)]
    const names = Object.keys(fields)
    const others = Object.keys(value).filter((key) => !Object.hasOwn(fields, key))
    const unknown = unknownNames(others, path, (key) => {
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
  (names: readonly string[], one: Check, what: string, there = names): Check =>
  (value, path) => {
    if (!isRecord(value) || !Object.keys(value).length) return [wrong(path, what, value)]
    const own = Object.keys(value).filter((key) => names.includes(key))
    const others = Object.keys(value).filter((key) => !names.includes(key))
    const unknown = unknownNames(others, path, (key) => {
      const near = nearest(key, names)
      const instead = near ? `did you mean "${near}"?` : `there are ${asked(there)}`
      return error(`${nameOf(path)}: there is no "${key}"; ${instead}`, [...path, key])
    })
    const bad = own.flatMap((key) => one(value[key], [...path, key]))
    return [...unknown, ...bad]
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
  if (value === 'trunk' || value === 'cloth' || value === 'tail') return []
  if (!isRecord(value) || !('stops' in value || 'axis' in value)) return joints(value, path)
  const stops = { axis: by(oneOf(['x', 'y', 'z'])), stops: list(stop, 1, 16, 'stops [place, joint]') }
  return object(
    stops,
    ['axis', 'stops'],
    '{ axis: "y", stops: [[0, "left_hand"], [0.1, "left_hand_index_1"]] }',
  )(value, path)
}
const onHead = object(
  { turn: number(-360, 360, 'degrees to the left of the front'), high: number(-1, 1), over: number(-1, 1, 'metres') },
  ['turn', 'high'],
  '{ turn: 180, high: 0.5 }, a place on the head, or { between: ["left_leg", "left_knee"], share: 0.5 }, or a joint like "left_hand"',
)
const betweenTwo = object(
  { between: (value, path) => list(joint, 2, 2, 'joints')(value, path), share },
  ['between', 'share'],
  '{ between: ["left_leg", "left_knee"], share: 0.5 }',
)
const base: Check = (value, path) => {
  if (typeof value === 'string') return joint(value, path)
  return (isRecord(value) && 'between' in value ? betweenTwo : onHead)(value, path)
}
/** A place of a line. */
const linePoint: Check = (value, path) =>
  Array.isArray(value)
    ? place(value, path)
    : object({ at: place, base, on }, [], '[0, 1, 0], or { base: "left_hand", at: [0, -0.1, 0] }')(value, path)
const moves = named(
  SHAPES,
  object({ by: place, size: numbers('x, y, z', 0, 10, 'factors'), turn }, [], '{ by: [0, 0.01, 0] }'),
  'face shapes with what they do, like { jaw_drop: { by: [0, -0.02, 0] } }',
  // Those an actor moves: the others are there for a hand only.
  ACTED_SHAPES,
)

// ── The kinds of forms ──────────────────────────────────────────────────────

const thickness = curveOf(length)
const shared = { kind: () => [], color: tone, on, moves } satisfies Fields
const flag = by(boolean)
const sides = whole(3, 64)
const STEPS: readonly NonNullable<BoxForm['steps']>[] = [1, 2, 4, 8]
const steps: Check = (value, path) =>
  STEPS.includes(value as never)
    ? []
    : [wrong(path, `${STEPS.join(', ')}, the strips of a round edge (1 a bevel)`, value)]
const ring = object(
  { at: place, wide: length, deep: length, tip: number(-360, 360, 'degrees') },
  ['at', 'wide', 'deep'],
  '{ at: [0, 0.1, 0], wide: 0.1, deep: 0.08 }',
)
const solid = { ...shared, base, both: flag, at: place, size, turn }
const point = numbers('x, y', -FAR, FAR, 'left and up')

/** How thick hair is, by height. */
const rows = list(
  (row, at) =>
    Array.isArray(row) && row.length === 2 && inside(row[0], -6, 1)
      ? curveOf(ofFace)(row[1], [...at, 1])
      : [wrong(at, 'a row [height, thickness]', row)],
  ...([1, 16, 'rows [height, thickness]'] as const),
)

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
    fields: { ...solid, round: length, steps, top: numbers('wide, deep', LEAST, FAR, 'metres from edge to edge') },
    needed: ['size', 'color'],
    like: '{ kind: "box", color: "#3b4a5e", base: "left_leg", at: [0, -0.2, 0], size: [0.12, 0.4, 0.12] }',
  },
  line: {
    fields: {
      ...{ ...shared, base, both: flag, sides, thick: thickness, straight: flag },
      points: list(linePoint, 2, 100, 'points'),
    },
    needed: ['points', 'thick', 'color'],
    like: '{ kind: "line", color: "#4a3b32", points: [[0, 1, 0], [0, 1.2, 0.1], { base: "head" }], thick: 0.03 }',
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
      ...{ corners: list(point, 4, 4, 'corners [x, y]'), size: numbers('wide, tall', LEAST, FAR, 'edge to edge') },
    },
    needed: ['lies', 'color'],
    like: '{ kind: "flat", color: "#1c1c1c", lies: "trunk", at: [0, 0.8], size: [0.03, 0.03] }',
  },
  cap: {
    fields: {
      ...{ ...shared, line: curveOf(number(-6, 1, '1 the crown, -1 the chin')), hangs: number(-1, 1) },
      thick: (value, path) => {
        if (typeof value === 'number') return ofFace(value, path)
        const found = rows(value, path)
        return found.length ? found : inOrder(value as Pairs, path, 'row')
      },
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
  path: 'line',
  curve: 'line',
  capsule: 'line',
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
    ...{ lids: tone, lash: tone, light: tone, square: flag },
  },
  ['at', 'size'],
  '{ at: [0.3, 0.05], size: [0.1, 0.16], color: "#1c1c1c" }',
)
const face = object(
  {
    eyes,
    brows: object(
      { at: facePoint, size: faceSize, tilt: number(-1, 1), color: tone, square: flag },
      ['at', 'size', 'color'],
      '{ at: [0.3, 0.35], size: [0.35, 0.06], color: "#4a3324" }',
    ),
    nose: object(
      { y: number(-1, 1), wide: inFace, long: inFace, deep: inFace, color: tone },
      ['y', 'wide', 'long', 'deep', 'color'],
      '{ y: -0.1, wide: 0.17, long: 0.26, deep: 0.26, color: "#c08a6c" }',
    ),
    mouth: object(
      {
        ...{ y: number(-1, 1), wide: inFace, lips: number(0, 0.5), square: flag },
        ...{ color: tone, inside: tone, teeth: tone, tongue: tone },
      },
      ['y', 'wide', 'lips', 'color'],
      '{ y: -0.5, wide: 0.5, lips: 0.03, color: "#7c2430" }',
    ),
  },
  [],
  '{ eyes: { … }, mouth: { … } }',
)
const bones = object(
  {
    ...{ hip: real(0.02), hipWidth: real(0.02), shoulder: real(0.04), shoulderWidth: real(0.02), arm: real(0.01) },
    ...{ hand: real(0.005), ankle: real(0), foot: real(0.01) },
    ...{ places: named(JOINTS, place, 'joints with places, like { hips: [0, 0.9, 0] }') },
  },
  [],
  '{ hip: 0.9, shoulder: 1.4 }',
)
/** So many letters a name may have. */
const LONGEST = 60
const part = object(
  {
    name: (value, path) =>
      typeof value === 'string' && value.trim() && value.length <= LONGEST
        ? []
        : [wrong(path, `a name like "hair", of up to ${LONGEST} letters`, value)],
    ...{ material: by(oneOf(MATERIAL_KINDS)), roughness: share, forms: list(form, 0, 300, 'forms') },
  },
  ['name', 'material', 'forms'],
  '{ name: "shirt", material: "cloth", forms: [ … ] }',
)
const draft = object(
  {
    id: (value, path) =>
      typeof value === 'string' && /^[a-z][a-z0-9-]*$/.test(value) && value.length <= LONGEST
        ? []
        : [wrong(path, 'the name of the look with a number, like "puppet-1"', value)],
    ...{ height: by(metres(0.3, 3)), sole: by(metres(0, 0.5)), bones, face, parts: list(part, 1, 40, 'parts') },
    head: object(
      {
        ...{ kind: by(oneOf(['egg', 'box'])), middle: real(0), round: length },
        ...{ wide: real(0.01), tall: real(0.01), deep: real(0.01) },
        ...{ cheeks: number(-0.1, 0.2), color: tone },
      },
      ['wide', 'tall', 'deep', 'color'],
      '{ wide: 0.3, tall: 0.3, deep: 0.25, color: "#d9a07e" }',
    ),
    trunk: object(
      {
        ...{
          top: real(0),
          bottom: real(0),
          wide: curveOf(real(0.02)),
          deep: number(0.05, 5, 'a share of its width'),
          color: tone,
        },
        ...{ round: numbers('top, bottom', 0, 1, 'metres'), square: number(0, 0.4) },
      },
      ['wide'],
      '{ wide: [[0.8, 0.3], [1.3, 0.35]], color: "#d9a07e" }',
    ),
    measures: named(
      [...MEASURE_NAMES, 'seat'],
      (value, path) => real(...measureRange(`${path.at(-1)}`))(value, path),
      'measures in metres, like { thigh: 0.5 }',
    ),
  },
  ['id', 'height', 'head', 'parts'],
  '{ id: "block-1", height: 1.7, head: { … }, parts: [ … ] }',
)

/** Parts of the face that are drawn from `face`. */
const FACE_PARTS = ['eyes', 'lids', 'mouth', 'brows', 'lashes']
const most = (curve: Curve) => Math.max(...pointsOf(curve).map(([, value]) => value))
/** Edges of the trunk, and joints that carry it and the legs, are at least so far from each other. */
const APART = 0.02
/** A number for a message. */
const short = (value: number) => Number(value.toFixed(4))

/** What can only be said when every field is right by itself. */
function togetherErrors(given: Draft): Problem[] {
  const problems: Problem[] = []
  const lengths = lengthsOf(given)
  for (const [low, high] of [
    ['ankle', 'hip'],
    ['hip', 'shoulder'],
  ] as const) {
    if (lengths[high] - lengths[low] >= APART) continue
    const written = given.bones?.[low] === undefined ? high : low
    problems.push(
      error(
        `bones.${low} ${short(lengths[low])} is not ${APART} m below bones.${high} ${short(lengths[high])}: both are heights over the floor`,
        ['bones', written],
      ),
    )
  }
  if (given.trunk) {
    const { top, bottom } = new Trunk(given.trunk, lengths)
    if (top - bottom < APART) {
      problems.push(
        error(
          `the trunk goes from its top ${short(top)} down to its bottom ${short(bottom)}: write a top that is at least ${APART} m higher`,
          ['trunk'],
        ),
      )
    }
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
  problems.push(...countErrors(given))
  // What is laid out from here on needs all of that to be right.
  if (problems.length) return problems
  const body = bodyOf(given)
  return [...jointErrors(given, body), ...measureErrors(given, body)]
}

/** More vertices than a stage can be asked to draw: counted from the numbers, before any is made. */
function countErrors(given: Draft): Problem[] {
  const { parts, all, moved } = countOf(given)
  const said = (n: number) => n.toLocaleString('en-US')
  const problems: Problem[] = []
  if (all > MOST_VERTICES) {
    const p = parts.indexOf(Math.max(...parts))
    problems.push(
      error(
        `the draft asks for up to ${said(all)} vertices, ${said(parts[p]!)} of them in ${nameOf(['parts', p])}, and a figure has at most ${said(MOST_VERTICES)} (a puppet has about 9,000): take fewer forms, rings or sides`,
        ['parts', p],
      ),
    )
  }
  if (moved > MOST_MOVED) {
    problems.push(
      error(
        `moves asks for up to ${said(moved)} places, one for each vertex and each face shape that moves it, and a figure has at most ${said(MOST_MOVED)}: give moves to fewer forms, or fewer face shapes to each`,
        ['parts'],
      ),
    )
  }
  return problems
}

/** Joints in one place have no way from one to the next: nothing can turn or hang there. */
function jointErrors({ bones = {}, parts }: Draft, { bones: laid }: Body): Problem[] {
  const near = (a: JointName, b: JointName) => far(sub(laid.at(a), laid.at(b))) < LEAST
  const { joints } = laid.skeleton
  const pairs = joints.flatMap(({ name, parent }): [JointName, JointName][] =>
    parent < 0 ? [] : [[name, joints[parent]!.name]],
  )
  // Free cloth lies over the whole leg too.
  const legs: [JointName, JointName][] = [
    ['left_foot', 'left_leg'],
    ['right_foot', 'right_leg'],
  ]
  const together = [...pairs, ...legs].filter(([a, b]) => near(a, b))
  if (together.length) {
    return together.map(([a, b]) => {
      const placed = [a, across(a), b, across(b)].find((name) => bones.places?.[name])
      return error(
        `the joints ${b} and ${a} are in the same place: ${placed ? 'put one of them somewhere else' : 'change the heights and lengths in bones, or give one of them a place in bones.places'}`,
        placed ? ['bones', 'places', placed] : ['bones'],
      )
    })
  }
  /** The first place of a line or a tube that is that of the one before. */
  const again = (form: Form, path: Path, side = ''): Problem[] => {
    if (form.kind === 'line') {
      const places = placesOf(form, laid)
      const i = places.findIndex((at, n) => n > 0 && far(sub(at, places[n - 1]!)) < LEAST)
      if (i < 0) return []
      const say = `${nameOf(path)}: its points ${i - 1} and ${i} are in the same place${side}, a line has no way between them: leave one out`
      return [error(say, [...path, 'points', i])]
    }
    if (form.kind !== 'tube') return []
    const i = form.joints.findIndex((name, n) => n > 0 && near(name, form.joints[n - 1]!))
    if (i < 0) return []
    const say = `${nameOf(path)}: the joints ${form.joints[i - 1]} and ${form.joints[i]} are in the same place, a tube has no way between them`
    return [error(say, [...path, 'joints', i])]
  }
  return parts.flatMap(({ forms }, p) =>
    forms.flatMap((form, f) => {
      const path = ['parts', p, 'forms', f]
      const own = again(form, path)
      // The other side has joints of its own, which may have been put somewhere else.
      const other = 'both' in form && form.both && !own.length
      return other ? again(mirrored(form), path, ' on the other side (both)') : own
    }),
  )
}

/** Measures that follow from the numbers alone and are more or less than a figure may say of itself. */
function measureErrors({ measures = {}, sole = 0, head, bones = {} }: Draft, body: Body): Problem[] {
  const { eyeHeight, ...girths } = plainMeasures(body)
  const eyes = eyeHeight + sole
  const problems = Object.entries(girths).flatMap(([name, value]) => {
    const [, high] = measureRange(name)
    if (value <= high || measures[name as keyof typeof measures] !== undefined) return []
    return [
      error(
        `the trunk is ${short(value)} m around at the height of its ${name}, and a figure has up to ${high}: make it narrower, or say measures.${name}`,
        ['trunk', 'wide'],
      ),
    ]
  })
  const [low, high] = measureRange('eyeHeight')
  if (eyes >= low && eyes <= high) return problems
  const eye = (['left_eye', 'right_eye'] as const).find((name) => bones.places?.[name])
  const path = eye ? ['bones', 'places', eye] : head.middle === undefined ? ['height'] : ['head', 'middle']
  return [
    ...problems,
    error(
      `the eyes are ${short(eyes)} m over the floor${sole ? ' with the soles' : ''}, and a figure has them from ${low} to ${high}: change ${nameOf(path)}`,
      path,
    ),
  ]
}

/** What four corners go around. */
const areaOf = (corners: readonly (readonly [number, number])[]) =>
  Math.abs(
    corners.reduce((sum, [x, y], i) => {
      const [nx, ny] = corners[(i + 1) % corners.length]!
      return sum + (x * ny - nx * y) / 2
    }, 0),
  )

function formErrors(form: Form, path: Path, given: Draft): Problem[] {
  const name = nameOf(path)
  const say = (message: string, field?: string) => [error(`${name}: ${message}`, field ? [...path, field] : path)]
  if ((form.kind === 'cloth' || (form.kind === 'flat' && form.lies === 'trunk')) && !given.trunk) {
    const instead = form.kind === 'cloth' ? 'take rings or boxes' : 'take a thin box'
    return say(
      `${form.kind === 'cloth' ? 'cloth' : 'a flat piece'} lies on the trunk, and there is none: give the draft a trunk (without a color it is not drawn), or ${instead}`,
    )
  }
  if (form.kind === 'cloth' && form.from - form.to < 0.01) {
    return say(
      `it goes from its upper edge (from: ${form.from}) down to its lower one (to: ${form.to}): write a from that is at least 0.01 m higher`,
      'to',
    )
  }
  if (form.kind === 'tube') {
    const { from = 0, to = 1 } = form
    if (to - from < 0.01)
      return say(`it ends (to: ${to}) before it begins (from: ${from}): write a to that is at least 0.01 more`, 'to')
    const twice = form.joints.find((one, i) => form.joints.indexOf(one) !== i)
    if (twice) return say(`it goes to the joint ${twice} twice`, 'joints')
    if (most(form.thick) < LEAST) return say('it is 0 thick: give its diameter in metres', 'thick')
  }
  if (form.kind === 'line' && most(form.thick) < LEAST)
    return say('it is 0 thick: give its diameter in metres', 'thick')
  if (form.kind === 'rings' && form.rings.every(({ wide, deep }) => Math.min(wide, deep) < LEAST)) {
    return say('no ring of it is wide and deep: give one of them a size in metres', 'rings')
  }
  if (form.kind === 'flat') {
    const round = form.at !== undefined && form.size !== undefined
    if (round === (form.corners !== undefined)) {
      return say('a flat piece has either four corners, or at and size when it is round')
    }
    if (form.corners && areaOf(form.corners) < LEAST * LEAST) {
      return say('its corners lie in a line or cross over: write them one after the other around it', 'corners')
    }
  }
  return []
}

/**
 * What is wrong with a figure as data, before anything is built from it: every problem with the way to its place. Takes
 * what a program or a JSON reader handed over, whatever that is: it never throws, and it comes to an end.
 *
 * Experimental, as the data itself.
 */
export function checkDraft(given: unknown): Problem[] {
  try {
    return mistakesOf(given)
  } catch (cause) {
    // A field that throws when it is read.
    return [error(`the draft can not be read: ${reasonOf(cause)}`, [])]
  }
}

function mistakesOf(given: unknown): Problem[] {
  // One number that is none makes many: what it came from is told once.
  const { numbers: none, endless } = lookedThrough(given)
  if (endless) return [endless]
  const errors = draft(given, []).filter(({ message }) => !none || !/\b(NaN|Infinity)\b/.test(message))
  if (none || errors.length) return [...(none ? [none] : []), ...grouped(errors)]
  return grouped(togetherErrors(given as Draft))
}
