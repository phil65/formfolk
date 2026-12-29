// A figure as plain data: what the check says about it, and that one written by hand draws, packs and acts.
import { expect, test } from 'bun:test'
import {
  buildDraft,
  checkDraft,
  checkFigure,
  type Draft,
  type Form,
  packFigure,
  type Part,
  puppetDraft,
  SHAPES,
} from '../src'
import { ACTED_SHAPES, createActor } from '../src/act'
import { diceOf } from '../src/draft'
import { countOf } from '../src/draft/count'
import { shapeAcross } from '../src/draft/mirror'
import { jointsOf, posed, POSES } from '../src/figure'
import { JOINTS } from '../src/model'

/** A person of a few boxes: nothing of the puppet, no trunk to lay cloth on. */
const block: Draft = {
  id: 'block-1',
  height: 1.6,
  bones: { hip: 0.62, hipWidth: 0.2, shoulder: 1.14, shoulderWidth: 0.52, arm: 0.42, ankle: 0.08, foot: 0.1 },
  head: { kind: 'box', wide: 0.44, tall: 0.44, deep: 0.4, round: 0.05, color: '#d9a07e' },
  face: {
    eyes: { at: [0.4, 0.05], size: [0.16, 0.24] },
    mouth: { y: -0.45, wide: 0.5, lips: 0.02, color: '#3d1219' },
  },
  parts: [
    {
      name: 'skin',
      material: 'skin',
      forms: [
        { kind: 'box', base: 'left_hand', at: [0, -0.05, 0], size: [0.12, 0.12, 0.12], both: true, color: '#d9a07e' },
        // A beard that goes down with the jaw.
        {
          ...{ kind: 'box', base: 'head', at: [0, -0.03, 0.2], size: [0.3, 0.06, 0.06], color: '#4a3324' },
          moves: { jaw_drop: { by: [0, -0.05, 0] }, mouth_left: { by: [0.02, 0, 0], turn: [0, 0, 10] } },
        },
      ],
    },
    {
      name: 'shirt',
      material: 'cloth',
      forms: [
        { kind: 'box', at: [0, 0.88, 0], size: [0.38, 0.52, 0.22], color: '#c8553d' },
        { kind: 'box', base: 'left_arm', at: [0, -0.1, 0], size: [0.13, 0.22, 0.13], both: true, color: '#c8553d' },
        { kind: 'box', base: 'left_elbow', at: [0, -0.1, 0], size: [0.12, 0.2, 0.12], both: true, color: '#c8553d' },
      ],
    },
    {
      name: 'trousers',
      material: 'cloth',
      forms: [
        {
          ...{ kind: 'tube', joints: ['left_leg', 'left_knee', 'left_foot'], thick: 0.16, both: true },
          ...{ round: true, color: '#3b4a5e' },
        },
      ],
    },
    {
      name: 'shoes',
      material: 'leather',
      forms: [
        { kind: 'box', at: [0.1, 0.05, 0.05], size: [0.16, 0.1, 0.27], on: 'left_foot', both: true, color: '#222222' },
      ],
    },
  ],
}
const figure = buildDraft(block, { name: 'Bo', manner: 'lively' })
/** The figure of boxes with some values changed, wrong ones too: `['parts.0.name', 5]`. */
function changed(...changes: [path: string, value: unknown][]): unknown {
  const draft: unknown = structuredClone(block)
  for (const [path, value] of changes) {
    const keys = path.split('.')
    const inside = keys.slice(0, -1).reduce((at, key) => (at as Record<string, unknown>)[key], draft)
    ;(inside as Record<string, unknown>)[keys.at(-1)!] = value
  }
  return draft
}
const said = (draft: unknown) => checkDraft(draft).map(({ path, message }) => `${path.join('.')} | ${message}`)

/** The lowest and the highest number of a part along an axis. */
const span = ({ positions }: Part, axis: number) => {
  const all = [...positions].filter((_, i) => i % 3 === axis)
  return [Math.min(...all), Math.max(...all)] as const
}

test('a figure of a few boxes is one: no problems, all 46 shapes of an actor move something', () => {
  expect(checkDraft(block)).toEqual([])
  expect(checkFigure(figure)).toEqual([])
  expect(figure).toMatchObject({ name: 'Bo', model: 'block-1', manner: 'lively' })
  expect(figure.parts.map(({ name }) => name)).toEqual(['skin', 'eyes', 'mouth', 'shirt', 'trousers', 'shoes'])
  const moved = new Set(figure.parts.flatMap(({ shapes }) => shapes.map(({ shape }) => SHAPES[shape])))
  expect(ACTED_SHAPES.filter((name) => !moved.has(name))).toEqual([])
  expect(packFigure(figure).length).toBeGreaterThan(1000)
  // Through JSON it is the same figure.
  expect(buildDraft(JSON.parse(JSON.stringify(block)), { name: 'Bo', manner: 'lively' })).toEqual(figure)
})

test('its measures come from the data: legs from the lowest of its trunk, the seat from its thighs', () => {
  const { height, inseam, seat, thigh, eyeHeight, arm, soleHeight } = figure.measures
  expect(height).toBe(1.6)
  expect(inseam).toBeCloseTo(0.62, 5)
  expect(seat).toBeCloseTo(0.08, 3)
  expect(thigh).toBeCloseTo(Math.PI * 0.16, 2)
  expect(eyeHeight).toBeCloseTo(1.6 - 0.22 + 0.05 * 0.22, 5)
  expect([arm, soleHeight]).toEqual([0.42, 0])
  expect(buildDraft({ ...block, measures: { seat: 0.1 } }).measures.seat).toBe(0.1)
})

test('it walks and sits without a broken number, its feet on the floor', () => {
  const actor = createActor(figure)
  const there = actor.go({ at: 0.2, to: [0, 0, 1.5] })
  const seated = actor.sit({ at: there + 0.2, height: 0.35 })
  actor.say('Hello', { at: seated })
  for (let t = 0; t < seated + 1; t += 0.2) {
    const pose = actor.poseAt(t)
    expect([...pose.root, ...pose.turns, ...pose.shapes].every(Number.isFinite)).toBe(true)
    let low = 9
    for (const part of figure.parts) {
      const at = posed(figure, part, pose)
      expect(at.every(Number.isFinite)).toBe(true)
      for (let i = 1; i < at.length; i += 3) low = Math.min(low, at[i]!)
    }
    if (t < there) expect(Math.abs(low)).toBeLessThan(0.05)
  }
})

test('`both` mirrors a form with its joints and its moves', () => {
  for (const { positions } of figure.parts.filter(({ name }) => name === 'trousers' || name === 'shoes')) {
    const at = (x: number, i: number) =>
      [x, positions[i + 1]!, positions[i + 2]!].map((n) => Math.round(n * 1e5) + 0).join()
    const xs = Array.from({ length: positions.length / 3 }, (_, v) => v * 3)
    const all = new Set(xs.map((i) => at(positions[i]!, i)))
    for (const i of xs) expect(all.has(at(-positions[i]!, i))).toBe(true)
  }
  expect(shapeAcross('mouth_left')).toBe('mouth_right')
  expect(shapeAcross('eyes_look_left_l')).toBe('eyes_look_right_r')
  expect(shapeAcross('lip_funneler_lb')).toBe('lip_funneler_rb')
  expect(shapeAcross('jaw_drop')).toBe('jaw_drop')
  // Every name turns into one there is, and back.
  for (const name of SHAPES) {
    expect(SHAPES).toContain(shapeAcross(name))
    expect(shapeAcross(shapeAcross(name))).toBe(name)
  }
})

test('soles are drawn below 0, and the figure stands on them', () => {
  const tall = buildDraft({ ...block, sole: 0.03 })
  expect(tall.measures).toMatchObject({ height: 1.6, soleHeight: 0.03 })
  expect(tall.measures.eyeHeight).toBeCloseTo(figure.measures.eyeHeight + 0.03, 6)
  expect(span(tall.parts.at(-1)!, 1)[0]).toBeCloseTo(0.03, 6)
})

test('a place of a joint may be said, and its pair follows', () => {
  const joints = buildDraft({ ...block, bones: { ...block.bones, places: { left_leg: [0.2, 0.6, 0] } } }).skeleton
    .joints
  const at = (name: string) => joints.find((joint) => joint.name === name)!.rest
  expect([at('left_leg'), at('right_leg')]).toEqual([
    [0.2, 0.6, 0],
    [-0.2, 0.6, 0],
  ])
})

test('a wrong value says where it is and what to write', () => {
  const draft = changed(
    ['height', 160],
    ['parts.0.forms.0.size', [0.1, 0.1]],
    ['parts.0.forms.1.base', 'left_hnad'],
    ['parts.1.forms.0.colour', '#fff'],
    ['parts.1.forms.1.kind', 'cube'],
    [
      'parts.2.forms.0.thick',
      [
        [0.5, 0.1],
        [0.2, 0.1],
      ],
    ],
    ['face.eyes.size', undefined],
  )
  expect(said(draft)).toEqual([
    'height | height is 160 m: measures are in metres, write 1.6',
    'face.eyes | face.eyes needs size: write fields like { at: [0.3, 0.05], size: [0.1, 0.16], color: "#1c1c1c" }',
    'parts.0.forms.0.size | parts[0].forms[0].size must be [x, y, z], each from 0.001 to 4 (metres from edge to edge), got [0.1,0.1]',
    expect.stringMatching(
      /^parts\.0\.forms\.1\.base \| parts\[0\]\.forms\[1\]\.base: there is no "left_hnad"; did you mean "left_hand"\?/,
    ),
    'parts.1.forms.0.colour | parts[1].forms[0]: no field is called "colour"; did you mean "color"?',
    expect.stringMatching(/^parts\.1\.forms\.1\.kind \| .*there is no "cube"; did you mean "box"\?/),
    'parts.2.forms.0.thick.1 | parts[2].forms[0].thick goes from low to high, but its point 1 is not after the one before',
  ])
  expect(checkDraft(draft).every(({ severity }) => severity === 'error')).toBe(true)
  expect(() => buildDraft(draft as Draft)).toThrow(/^This is no figure yet:\n- height is 160 m/)
  expect(said(null)[0]).toMatch(/^ \| a draft must be fields like \{ id: "block-1"/)
  expect(said({})).toHaveLength(4)
})

test('what does not fit together is told when each field is right', () => {
  const color = '#112233'
  const draft = changed(
    ['bones.hip', 1.2],
    ['parts.1.name', 'skin'],
    ['parts.2.name', 'mouth'],
    [
      'parts.2.forms',
      [
        { kind: 'cloth', from: 1, to: 0.5, out: 0.01, color },
        { kind: 'flat', lies: 'face', at: [0, 0], color },
        { kind: 'tube', joints: ['left_leg', 'left_leg'], thick: 0.1, color },
      ],
    ],
  )
  const problems = said(draft)
  expect(problems[0]).toBe(
    'bones.hip | bones.hip 1.2 is not 0.02 m below bones.shoulder 1.14: both are heights over the floor',
  )
  expect(problems[1]).toBe('parts.1.name | parts[0] and parts[1] are both called "skin": put their forms in one')
  expect(problems[2]).toMatch(/^parts\.2\.name \| parts\[2\] is called mouth, a part that is made from face/)
  expect(problems[3]).toMatch(
    /^parts\.2\.forms\.0 \| .*lies on the trunk, and there is none: give the draft a trunk \(without a color it is not drawn\), or take rings/,
  )
  expect(problems[4]).toMatch(/^parts\.2\.forms\.1 \| .*either four corners, or at and size/)
  expect(problems[5]).toMatch(/^parts\.2\.forms\.2\.joints \| .*goes to the joint left_leg twice/)
  expect(problems).toHaveLength(6)
  // A height that is left out counts as what it comes to.
  expect(said({ ...block, bones: { hip: 1.5 } })[0]).toMatch(
    /^bones\.hip \| bones\.hip 1\.5 is not 0\.02 m below bones\.shoulder 1\.3/,
  )
  expect(said({ ...block, trunk: { wide: 0.3, top: 0.5, bottom: 0.6, color } })[0]).toMatch(
    /^trunk \| the trunk goes from/,
  )
})

test('the puppet is such data: small, whole through JSON, thrown by named dice', () => {
  const person = { seed: 5, hair: { style: 'curls' } } as const
  const draft = puppetDraft(person, diceOf(person, 'puppet'))
  expect(checkDraft(draft)).toEqual([])
  const text = JSON.stringify(draft)
  expect(text.length).toBeLessThan(40_000)
  expect(JSON.parse(text)).toEqual(draft)
  const dice = diceOf({ seed: 5, face: { seed: 6 } }, 'puppet')
  expect(dice.normal('a')).toBe(dice.body.normal('a'))
  expect(dice.normal('a')).not.toBe(dice.face.normal('a'))
  expect(diceOf({}, 'puppet').normal('a')).toBe(0)
})

// ── What passes the check gives a whole figure ──────────────────────────────

const color = '#112233'
const stick: Draft = {
  id: 'stick-1',
  height: 1.6,
  bones: { hip: 0.72, hipWidth: 0.06, shoulder: 1.2, shoulderWidth: 0.08, arm: 0.46, ankle: 0.03, foot: 0.08 },
  head: { wide: 0.36, tall: 0.36, deep: 0.1, color: '#f4f2ec' },
  parts: [
    {
      name: 'skin',
      material: 'skin',
      forms: [
        { kind: 'tube', joints: ['hips', 'spine_1', 'spine_2', 'spine_3', 'neck', 'head'], thick: 0.035, color },
        { kind: 'tube', joints: ['left_arm', 'left_elbow', 'left_hand'], thick: 0.035, round: true, both: true, color },
        { kind: 'tube', joints: ['left_leg', 'left_knee', 'left_foot'], thick: 0.035, round: true, both: true, color },
      ],
    },
  ],
}
/** One with every field that the others leave out. */
const all: Draft = {
  id: 'all-1',
  height: 1.7,
  sole: 0.03,
  bones: {
    ...{ hip: 0.85, hipWidth: 0.17, shoulder: 1.4, shoulderWidth: 0.36, arm: 0.5, hand: 0.08, ankle: 0.07, foot: 0.14 },
    places: { left_knee: [0.1, 0.45, 0.02], head: [0, 1.47, 0] },
  },
  head: { kind: 'egg', middle: 1.55, wide: 0.2, tall: 0.3, deep: 0.22, cheeks: 0.05, color },
  trunk: {
    ...{ top: 1.4, bottom: 0.8, deep: 0.7, round: [0.08, 0.05], color },
    wide: [
      [0.8, 0.3],
      [1.4, 0.35],
    ],
  },
  measures: { thigh: 0.5, seat: 0.1, inseam: 0.8, chest: 0.9 },
  face: {
    eyes: {
      at: [0.3, 0.05],
      size: [0.2, 0.2],
      tilt: 0.1,
      color,
      white: '#ffffff',
      iris: color,
      lids: color,
      lash: color,
    },
    brows: { at: [0.3, 0.35], size: [0.3, 0.06], tilt: 0.1, color },
    nose: { y: -0.1, wide: 0.17, long: 0.26, deep: 0.26, color },
    mouth: { y: -0.5, wide: 0.5, lips: 0.03, color, inside: color, teeth: color, tongue: color },
  },
  parts: [
    {
      name: 'skin',
      material: 'skin',
      roughness: 0.5,
      forms: [
        {
          ...{ kind: 'rings', base: 'left_hand', square: 0.1, sides: 8, both: true, color },
          on: {
            axis: 'y',
            stops: [
              [-0.1, 'left_hand_index_1'],
              [0, { left_hand: 0.5, left_elbow: 0.5 }],
            ],
          },
          rings: [
            { at: [0, 0, 0], wide: 0, deep: 0, tip: 5 },
            { at: [0, -0.1, 0], wide: 0.08, deep: 0.04 },
          ],
        },
        {
          kind: 'tube',
          joints: ['left_arm', 'left_hand'],
          thick: { eased: [[0, 0.08]] },
          from: 0.1,
          to: 0.9,
          sides: 7,
          color,
        },
      ],
    },
    {
      name: 'hair',
      material: 'hair',
      forms: [
        {
          ...{ kind: 'cap', line: [[0, 0.5]], hangs: -0.4, on: { head: 0.7, neck: 0.3 }, color },
          thick: [
            [-1, 0.1],
            [0.5, [[0, 0.2]]],
          ],
        },
        {
          ...{ kind: 'ball', base: { turn: 180, high: 0.5, over: 0.02 }, size: [0.08, 0.08, 0.08], sides: 9, color },
          ...{ turn: [10, 20, 30], moves: { jaw_drop: { by: [0, 0.01, 0], size: [1, 1.1, 1], turn: [5, 0, 0] } } },
        },
        {
          kind: 'flat',
          lies: 'face',
          at: [0.5, -0.2],
          size: [0.2, 0.1],
          moves: { mouth_left: { by: [0, 0.05, 0] } },
          color,
        },
      ],
    },
    {
      name: 'clothes',
      material: 'cloth',
      forms: [
        { kind: 'cloth', from: 1.4, to: 0.5, out: 0.02, gap: 20, on: 'cloth', color },
        { kind: 'cloth', from: 0.95, to: 0.8, out: 0.01, closed: true, color },
        {
          ...{ kind: 'flat', lies: 'trunk', out: 0.02, over: 0.005, color },
          corners: [
            [0, 1.3],
            [0.05, 1.3],
            [0.05, 1.2],
            [0, 1.2],
          ],
        },
        { kind: 'box', base: 'left_foot', size: [0.1, 0.08, 0.25], turn: [0, 5, 0], round: 0.02, color },
      ],
    },
  ],
}

/** One with the forms and fields that came later: lines, boxes that taper, angular faces, a trunk that is not drawn. */
const angular: Draft = {
  id: 'angular-1',
  height: 1.6,
  head: { kind: 'box', wide: 0.3, tall: 0.34, deep: 0.28, round: 0.02, color },
  trunk: { wide: 0.3, deep: 0.6, round: [0, 0], square: 0.4 },
  face: {
    eyes: { at: [0.4, 0.05], size: [0.2, 0.26], color, light: '#ffffff', square: true },
    brows: { at: [0.4, 0.4], size: [0.3, 0.08], color, square: true },
    mouth: { y: -0.5, wide: 0.5, lips: 0.03, color, inside: color, teeth: color, tongue: color, square: true },
  },
  parts: [
    {
      name: 'skin',
      material: 'skin',
      forms: [
        {
          ...{ kind: 'line', thick: { eased: [[0, 0.05]] }, sides: 7, both: true, color },
          points: [
            { base: 'left_shoulder' },
            { base: 'left_arm' },
            { base: { between: ['left_arm', 'left_elbow'], share: 0.5 }, at: [0, 0, 0.01] },
            { base: 'left_elbow' },
            { base: 'left_hand', at: [0, 0.02, 0], on: { left_elbow: 0.5, left_hand: 0.5 } },
          ],
        },
        {
          ...{ kind: 'line', thick: [[0, 0.04]], base: 'head', on: { head: 0.5, spine_3: 0.5 }, straight: true, color },
          points: [
            [0, 0, -0.2],
            [0, -0.2, -0.2],
            [0, -0.3, -0.25],
          ],
          moves: { jaw_drop: { by: [0, 0.01, 0] } },
        },
      ],
    },
    {
      name: 'skirt',
      material: 'cloth',
      forms: [
        {
          kind: 'box',
          at: [0, 0.7, 0],
          size: [0.5, 0.3, 0.4],
          top: [0.3, 0.2],
          round: 0.02,
          steps: 1,
          on: 'cloth',
          color,
        },
        { kind: 'box', at: [0.1, 0.4, 0], size: [0.1, 0.1, 0.1], round: 0.02, steps: 2, on: 'tail', color },
        { kind: 'cloth', from: 1.2, to: 0.6, out: 0.02, gap: 40, color },
      ],
    },
  ],
}

type Way = (string | number)[]
/** The ways to everything in some data. */
const ways = (at: unknown, way: Way = []): Way[] =>
  typeof at === 'object' && at !== null
    ? [...(way.length ? [way] : []), ...Object.entries(at).flatMap(([key, one]) => ways(one, [...way, key]))]
    : [way]
const inside = (at: unknown, way: Way) => way.reduce((one, key) => (one as Record<string, unknown>)[key], at)
function put(data: unknown, way: Way, value: unknown): unknown {
  const copy = structuredClone(data)
  ;(inside(copy, way.slice(0, -1)) as Record<string, unknown>)[way.at(-1)!] = value
  return copy
}
const HOSTILE: readonly unknown[] = [
  ...[0, -1, 1e-320, 1e-9, 0.001, 0.02, 0.5, 1, 2, 3, 3.5, 64, 1e9, 1e308, null, true, '', 'constructor', '__proto__'],
  ...['head', 'cloth', [], {}, [0, 0], [0, 0, 0], [1e-320, 1e-320, 1e-320], [4, 4, 4], [[0, 0]], { constructor: 1 }],
  ...[JSON.parse('{ "__proto__": 1 }'), Array.from({ length: 5000 }, (_, i) => [i, 1])],
]
/** Vertices of a figure. */
const sizeOf = ({ parts }: { parts: readonly Part[] }) =>
  parts.reduce((sum, { positions }) => sum + positions.length / 3, 0)

test('whatever is put into a draft, it is refused with its place or gives a whole figure', () => {
  const next = diceOf({ seed: 1 }, 'hostile')
  let n = 0
  const pick = <T>(from: readonly T[]): T => from[Math.floor(next.chance(`${n++}`) * from.length)]!
  const puppet = puppetDraft({ seed: 5, hair: { style: 'curls' } }, diceOf({ seed: 5 }, 'puppet'))
  const through: string[] = []
  let [refused, built] = [0, 0]
  const run = (draft: Draft, way: Way, value: unknown) => {
    const given = put(draft, way, value)
    const said = `${draft.id} ${way.join('.')} = ${JSON.stringify(value).slice(0, 40)}`
    try {
      const problems = checkDraft(given)
      if (problems.length) {
        refused++
        if (problems.some(({ path, message }) => !path.length || /undefined|NaN|native code|\[object/.test(message))) {
          through.push(`${said}: ${problems[0]!.message}`)
        }
        return
      }
      const made = buildDraft(given as Draft)
      built++
      if (checkFigure(made).some(({ severity }) => severity === 'error')) through.push(`${said}: a broken figure`)
      if (sizeOf(made) > countOf(given as Draft).all) through.push(`${said}: more vertices than counted`)
    } catch (thrown) {
      through.push(`${said}: ${String(thrown)}`)
    }
  }
  const numbersOf = (draft: Draft) => ways(draft).filter((way) => typeof inside(draft, way) === 'number')
  // Every number of the body itself at nothing and next to nothing: what is worked out from it divides by it.
  const skirt: Form = { kind: 'cloth', from: 1.4, to: 0.5, out: 0.02, color }
  const body: Draft = { ...all, parts: [{ name: 'skirt', material: 'cloth', forms: [skirt] }] }
  for (const way of numbersOf(angular)) {
    run(angular, way, 0)
    run(angular, way, 1e-320)
  }
  for (const way of numbersOf(body)) {
    if (way[0] !== 'face') run(body, way, 0)
    if (way[0] !== 'parts') run(body, way, 1e-320)
  }
  // And anything anywhere, by chance.
  for (const [draft, times] of [
    [block, 120],
    [stick, 60],
    [all, 60],
    [angular, 120],
    [puppet, 8],
  ] as const) {
    const numbers = numbersOf(draft)
    for (let i = 0; i < times; i++) {
      // Every fourth time a number gets larger or smaller, which passes more often than what is no number at all.
      const way = pick(i % 4 ? ways(draft) : numbers)
      run(draft, way, i % 4 ? pick(HOSTILE) : (inside(draft, way) as number) * pick([0.1, 0.5, 0.8, 1.3, 2, -1]))
    }
  }
  expect(through).toEqual([])
  expect(refused).toBeGreaterThan(200)
  expect(built).toBeGreaterThan(60)
  // A second or two; more only on a machine that is busy.
}, 30_000)

test('more vertices than a stage can draw are refused before any is made', () => {
  const ring = { at: [0, 1, 0], wide: 0.1, deep: 0.1 }
  const tail = { kind: 'rings', rings: Array(100).fill(ring), sides: 64, color, on: 'left_leg' }
  expect(said(changed(['parts.1.forms', Array(100).fill(tail)]))).toEqual([
    expect.stringMatching(
      /^parts\.1 \| the draft asks for up to 65\d,\d{3} vertices, 65\d,\d{3} of them in parts\[1\], and a figure has at most 50,000/,
    ),
  ])
  const moves = Object.fromEntries(SHAPES.map((name) => [name, { by: [0, 0.01, 0] }]))
  expect(said(changed(['parts.1.forms', [{ ...tail, moves }]]))).toEqual([
    expect.stringMatching(/^parts \| moves asks for up to 444,\d{3} places/),
  ])
  // Near the limit every vertex is there, and moves.
  const large = buildDraft(
    changed([
      'parts.1.forms',
      [...Array(6).fill(tail), { ...tail, moves: { jaw_drop: { by: [0, 0.01, 0] } } }],
    ]) as Draft,
  )
  expect(checkFigure(large)).toEqual([])
  expect(sizeOf(large)).toBeGreaterThan(45_000)
})

test('sizes that are none, counts that are no whole numbers and names that are none of the table', () => {
  expect(said({ ...stick, head: { ...stick.head, color: 'constructor' } })).toEqual([
    'head.color | head.color: write a color as "#rrggbb", got "constructor"',
  ])
  expect(said(changed(['parts.1.forms.0.kind', '__proto__']))[0]).toMatch(/kind must be one of .*got "__proto__"$/)
  expect(said({ ...stick, head: { ...stick.head, tall: 1e-320 } })[0]).toMatch(/^head\.tall \| .*from 0\.01 to 3/)
  expect(said(changed(['bones.hipWidth', 0]))[0]).toMatch(/^bones\.hipWidth \| .*from 0\.02 to 3/)
  expect(said(changed(['parts.2.forms.0.sides', 3.5]))[0]).toMatch(/must be a whole number from 3 to 64, got 3\.5$/)
  const thick = [
    [0.8, 0.2],
    [-0.2, 0.05],
  ]
  expect(said(changed(['parts.1.forms', [{ kind: 'cap', line: 0, thick, color }]]))).toEqual([
    'parts.1.forms.0.thick.1 | parts[1].forms[0].thick goes from low to high, but its row 1 is not after the one before',
  ])
})

test('measures a figure cannot say of itself, and joints in one place', () => {
  const measures = { height: 0.1, inseam: 0, thigh: 0, seat: 2 }
  expect(checkDraft({ ...block, measures }).map(({ path }) => path.join('.'))).toEqual(
    Object.keys(measures).map((name) => `measures.${name}`),
  )
  expect(said({ ...stick, height: 2.9, sole: 0.4 })).toEqual([
    'height | the eyes are 3.129 m over the floor with the soles, and a figure has them from 0.3 to 3: change height',
  ])
  expect(said({ ...block, trunk: { wide: 2.5, color } })[0]).toMatch(/^trunk\.wide \| the trunk is 7\.\d+ m around/)
  expect(said(changed(['bones.places', { left_leg: [0.1, 0.5, 0], left_knee: [0.1, 0.5, 0] }]))).toContain(
    'bones.places.left_knee | the joints left_leg and left_knee are in the same place: put one of them somewhere else',
  )
  // What is worked out from the forms stays within what a figure may say.
  const wide = buildDraft({
    ...block,
    parts: [{ ...block.parts[0]!, forms: [{ kind: 'box', base: 'left_leg', size: [4, 4, 4], color }] }],
  })
  expect(wide.measures).toMatchObject({ thigh: 3, seat: 1 })
})

test('a cone from its tip looks out, and cloth that closes keeps its wall', () => {
  const drawn = (form: Form, trunk = all.trunk) =>
    buildDraft({
      ...{ id: 'one-1', height: 1.7, head: all.head, ...(trunk && { trunk }) },
      parts: [
        { name: 'skin', material: 'skin', forms: [] },
        { name: 'it', material: 'cloth', forms: [form] },
      ],
    }).parts.at(-1)!
  for (const [from, to] of [
    [0, 0.5],
    [0.5, 0],
  ] as const) {
    const cone = drawn({
      ...{ kind: 'rings', color },
      rings: [
        { at: [0, from, 0], wide: 0, deep: 0 },
        { at: [0, to, 0], wide: 0.2, deep: 0.2 },
      ],
    })
    const v = 20 * 3
    expect(cone.positions[v]).toBeCloseTo(0.1, 5)
    expect(cone.normals[v]).toBeGreaterThan(0.9)
  }
  const thin = drawn({ kind: 'cloth', from: 0.96, to: 0.95, out: 0.02, closed: true, color })
  expect(thin.positions.length / 3).toBe(2 * 28 + 2 * 29)
  expect(
    said({ ...all, parts: [{ ...all.parts[2], forms: [{ kind: 'cloth', from: 0.9, to: 0.896, out: 0, color }] }] })[0],
  ).toMatch(/^parts\.0\.forms\.0\.to \| .*at least 0\.01 m higher/)
  // Over the top of the trunk it goes down row by row, too.
  const high = drawn({ kind: 'cloth', from: 1.5, to: 1.45, out: 0.02, closed: true, color })
  const [low, top] = span(high, 1)
  expect([low, top].map((y) => Math.round(y * 1e4) / 1e4)).toEqual([1.45, 1.5])
})

test('a figure that came out broken is not handed out', () => {
  expect(() => buildDraft(block, { manner: 'sideways' as never })).toThrow(
    /^The draft block-1 has no mistake that checkDraft knows, and no whole figure came of it.*\n- manner is sideways/,
  )
})

// ── Lines, boxes, angular faces, cloth on a lap ─────────────────────────────

const drawnOf = (form: Form, draft: Partial<Draft> = {}) =>
  buildDraft({
    ...{ id: 'one-1', height: 1.7, head: { wide: 0.2, tall: 0.3, deep: 0.2, color }, ...draft },
    parts: [
      { name: 'skin', material: 'skin', forms: [] },
      { name: 'it', material: 'cloth', forms: [form] },
    ],
  })
/** What a closed skin holds, in litres: below 0 when it is inside out. */
function volumeOf({ positions: p, index }: Part): number {
  let sum = 0
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3]
    sum += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!)
    sum += p[a + 1]! * (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!)
    sum += p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!)
  }
  return (sum / 6) * 1000
}

test('a box with fewer strips on its edges, and one that tapers', () => {
  const box = { kind: 'box', at: [0, 1, 0], size: [0.2, 0.3, 0.1], round: 0.02, color } as const
  const of = (more: object) => drawnOf({ ...box, ...more } as Form).parts.at(-1)!
  const [bevel, two, four, eight] = [1, 2, 4, 8].map((steps) => of({ steps })) as [Part, Part, Part, Part]
  expect([bevel, two, four, eight].map(({ positions }) => positions.length / 3)).toEqual([24, 56, 152, 488])
  expect(of({})).toEqual(eight)
  // All of them as large, looking out, and nearly as full as the box of 6 litres.
  for (const part of [bevel, two, four, eight]) {
    expect(span(part, 0)).toEqual([expect.closeTo(-0.1, 6), expect.closeTo(0.1, 6)])
    expect(volumeOf(part)).toBeGreaterThan(5.5)
    expect(volumeOf(part)).toBeLessThan(6)
    for (let v = 0; v < part.normals.length; v += 3) {
      const [x, y, z] = [part.positions[v]!, part.positions[v + 1]! - 1, part.positions[v + 2]!]
      expect(x * part.normals[v]! + y * part.normals[v + 1]! + z * part.normals[v + 2]!).toBeGreaterThan(0)
    }
  }
  const boot = of({ top: [0.1, 0.05], round: 0 })
  const wide = (up: boolean) =>
    Math.max(...[...boot.positions].filter((_, i, all) => i % 3 === 0 && all[i + 1]! > 1 === up))
  expect([wide(false), wide(true)]).toEqual([expect.closeTo(0.1, 6), expect.closeTo(0.05, 6)])
  expect(said(put(angular, ['parts', 1, 'forms', 0, 'steps'], 3))[0]).toMatch(/must be 1, 2, 4, 8, the strips .*got 3$/)
})

test('a line goes through its points with round ends, and bends where its joints do', () => {
  const thick = 0.04
  const rope = drawnOf({
    ...{ kind: 'line', thick, color },
    points: [
      [0, 1, 0],
      [0.1, 1.2, 0],
      [0, 1.4, 0.1],
    ],
  }).parts.at(-1)!
  expect(volumeOf(rope)).toBeGreaterThan(0.4)
  const [low, high] = span(rope, 1)
  expect([low, high]).toEqual([expect.closeTo(0.98, 1.9), expect.closeTo(1.42, 1.9)])
  const arm: Form = {
    ...{ kind: 'line', thick, color },
    points: [{ base: 'left_arm' }, { base: 'left_elbow' }, { base: 'left_hand' }],
  }
  const figure = drawnOf(arm)
  const pose = POSES.sit(figure)
  const [part, joints] = [figure.parts.at(-1)!, jointsOf(figure, pose)]
  const at = posed(figure, part, pose)
  // In a bent arm it still goes along both bones: near the middle of each there is some of it all around.
  const place = (name: string) => {
    const j = figure.skeleton.joints.findIndex((joint) => joint.name === name) * 3
    return [joints[j]!, joints[j + 1]!, joints[j + 2]!]
  }
  const [shoulder, elbow, hand] = ['left_arm', 'left_elbow', 'left_hand'].map(place) as [number[], number[], number[]]
  const off = (p: number[], a: number[], b: number[]) => {
    const [way, to] = [b.map((x, i) => x - a[i]!), p.map((x, i) => x - a[i]!)]
    const t = Math.min(1, Math.max(0, way.reduce((s, x, i) => s + x * to[i]!, 0) / way.reduce((s, x) => s + x * x, 0)))
    return Math.hypot(...to.map((x, i) => x - t * way[i]!))
  }
  for (let v = 0; v < at.length; v += 3) {
    const p = [at[v]!, at[v + 1]!, at[v + 2]!]
    expect(Math.min(off(p, shoulder, elbow), off(p, elbow, hand))).toBeLessThan(0.6 * thick)
  }
  // The other side is its mirror, and a point between two joints lies there.
  const [left] = drawnOf({ ...arm, both: true }).parts.slice(-1)
  expect(span(left!, 0)[0]).toBeCloseTo(-span(left!, 0)[1], 6)
  const twice = put(angular, ['parts', 0, 'forms', 1, 'points', 1], [0, 0, -0.2])
  expect(said(twice)).toEqual([
    'parts.0.forms.1.points.1 | parts[0].forms[1]: its points 0 and 1 are in the same place, a line has no way between them: leave one out',
  ])
})

test('an angular face moves with all 46 shapes too, and a trunk without a color is not drawn', () => {
  const made = buildDraft(angular)
  expect(checkFigure(made).filter(({ severity }) => severity === 'error')).toEqual([])
  const moved = new Set(made.parts.flatMap(({ shapes }) => shapes.map(({ shape }) => SHAPES[shape])))
  expect(ACTED_SHAPES.filter((name) => !moved.has(name))).toEqual([])
  expect(made.measures.waist).toBeGreaterThan(0.8)
  // The dot of an eye is a rectangle: four vertices, and four of its light.
  expect(made.parts.find(({ name }) => name === 'eyes')!.positions.length / 3).toBe(2 * 8)
  const drawn = buildDraft({ ...angular, trunk: { ...angular.trunk!, color } })
  expect(sizeOf(drawn) - sizeOf(made)).toBe(12 * 28 + 2 * 29)
})

test('cloth lies down on the legs of who sits; the back of a tail hangs', () => {
  const legs: Form = { kind: 'tube', joints: ['left_leg', 'left_knee', 'left_foot'], thick: 0.12, both: true, color }
  const dressed = (cloth: Form) =>
    buildDraft({
      ...{ id: 'one-1', height: 1.7, head: { wide: 0.2, tall: 0.3, deep: 0.2, color }, trunk: { wide: 0.3, color } },
      parts: [
        { name: 'skin', material: 'skin', forms: [legs] },
        { name: 'it', material: 'cloth', forms: [cloth] },
      ],
    })
  const cone = [
    [0.55, 0.15],
    [0.95, 0.01],
  ] as const
  const skirt: Form = { kind: 'cloth', from: 0.95, to: 0.55, out: cone, color }
  /** How far the hem is over and under the joints of the hips when they sit. */
  const seated = (figure: ReturnType<typeof dressed>) => {
    const pose = POSES.sit(figure)
    const at = posed(figure, figure.parts.at(-1)!, pose)
    const hip = jointsOf(figure, pose)[JOINTS.indexOf('left_leg') * 3 + 1]!
    const rest = figure.parts.at(-1)!.positions
    const hem = [...at].filter((_, i) => i % 3 === 1 && rest[i]! < 0.56).map((y) => y - hip)
    return [Math.min(...hem), Math.max(...hem)] as const
  }
  const [low, high] = seated(dressed(skirt))
  // It stood 0.26 m around the leg; a thigh is 0.06 thick to each side.
  expect(high).toBeLessThan(0.13)
  expect(high).toBeGreaterThan(0.06)
  expect(low).toBeGreaterThan(-0.13)
  // One that ends above the knees lies nearly flat: its hem does not stand up to be looked into.
  const short = POSES.sit(dressed(skirt))
  const mini = dressed({ ...skirt, from: 0.95, to: 0.7 })
  const [rest, at] = [mini.parts.at(-1)!.positions, posed(mini, mini.parts.at(-1)!, short)]
  const front = [...at].filter((_, i) => i % 3 === 1 && rest[i]! < 0.71 && rest[i + 1]! > 0.05)
  const hip = jointsOf(mini, short)[JOINTS.indexOf('left_leg') * 3 + 1]!
  expect(Math.max(...front) - hip).toBeGreaterThan(0.06)
  expect(Math.max(...front) - hip).toBeLessThan(0.09)
  const [tail] = seated(dressed({ ...skirt, on: 'tail' }))
  expect(tail).toBeLessThan(-0.25)
  // Standing, both are the same.
  const [a, b] = [dressed(skirt), dressed({ ...skirt, on: 'tail' })]
  expect(a.parts.at(-1)!.positions).toEqual(b.parts.at(-1)!.positions)
})

/** How free cloth lies on whoever sits, by the side it hangs on; with thighs, for only on them something can lie. */
const thighs: Form = { kind: 'tube', joints: ['left_leg', 'left_knee', 'left_foot'], thick: 0.12, both: true, color }
const onThighs = (form: Form, draft: Partial<Draft> = {}) =>
  buildDraft({
    ...{ id: 'one-1', height: 1.7, head: { wide: 0.2, tall: 0.3, deep: 0.2, color }, trunk: { wide: 0.3 }, ...draft },
    parts: [
      { name: 'skin', material: 'skin', forms: [thighs] },
      { name: 'it', material: 'cloth', forms: [form] },
    ],
  }).skeleton.skinning.flatMap(({ drape }) => (drape ? [{ z: Math.sign(drape.toward[2]), lies: drape.lies }] : []))

test('cloth on one side only, or that ends at the hips, is not pressed flat where there is none', () => {
  const [low, high] = [0.72, 0.84]
  const apron = (z: number): Form => ({
    ...{ kind: 'box', on: 'cloth', color, at: [0, (low + high) / 2, z], size: [0.3, high - low, 0.02] },
  })
  for (const side of [1, -1]) {
    const lies = onThighs(apron(0.15 * side))
    expect(lies.length).toBeGreaterThan(0)
    const own = lies.filter(({ z }) => z === side)
    for (const { lies: one } of own) expect(one![1]).toBeLessThan(0.5)
    // What is beside the legs goes with the side there is.
    for (const { lies: one } of lies.filter(({ z }) => z === 0)) expect(one).toEqual(own[0]!.lies!)
    for (const { lies: one } of lies.filter(({ z }) => z === -side)) expect(one!.slice(1)).toEqual([1, 0])
  }
  // Bones may lie elsewhere than the cloth that hangs on them: here all of it is over the joints of the legs.
  const places = { left_leg: [0.1, 0.7, 0], left_knee: [0.1, 0.4, 0] } as const
  const band: Form = { kind: 'box', on: 'cloth', color, at: [0, 0.75, 0], size: [0.3, 0.1, 0.2] }
  const bones = { places: { left_leg: [...places.left_leg], left_knee: [...places.left_knee] } } as Draft['bones']
  const over = onThighs(band, { bones: bones! })
  expect(over.length).toBeGreaterThan(0)
  for (const { lies } of over) expect(lies).toBeUndefined()
})

test('the other side of a line and a tube has joints of its own', () => {
  const places = { left_arm: [0.25, 1.3, 0], right_arm: [-0.25, 1.1, 0] }
  const with_ = (form: object) => [
    ...said({
      ...{ id: 'one-1', height: 1.7, head: { wide: 0.2, tall: 0.3, deep: 0.2, color }, bones: { places } },
      parts: [{ name: 'skin', material: 'skin', forms: [form] }],
    }),
  ]
  const line = { kind: 'line', thick: 0.04, color, points: [{ base: 'left_arm' }, [0.25, 1.1, 0]] }
  expect(with_(line)).toEqual([])
  expect(with_({ ...line, both: true })).toEqual([
    'parts.0.forms.0.points.1 | parts[0].forms[0]: its points 0 and 1 are in the same place on the other side (both), a line has no way between them: leave one out',
  ])
  const far = { left_hand: [0.5, 1, 0], right_hand: [-0.3, 0.9, 0], left_leg: [0.1, 0.9, 0], right_leg: [-0.3, 0.9, 0] }
  const tube = { kind: 'tube', thick: 0.04, color, joints: ['left_hand', 'left_leg'], both: true }
  const crossed = {
    ...{ id: 'one-1', height: 1.7, head: { wide: 0.2, tall: 0.3, deep: 0.2, color }, bones: { places: far } },
    parts: [{ name: 'skin', material: 'skin', forms: [tube] }],
  }
  expect(said(crossed)).toEqual([
    'parts.0.forms.0.joints.1 | parts[0].forms[0]: the joints right_hand and right_leg are in the same place, a tube has no way between them',
  ])
})

test('a check comes to an end and never throws, whatever it is handed', () => {
  let deep: unknown = 1
  for (let i = 0; i < 20_000; i++) deep = [deep]
  let wide: unknown = 1
  for (let i = 0; i < 60; i++) wide = [wide, wide]
  const loop: Record<string, unknown> = {}
  Object.assign(loop, { one: loop, two: loop, parts: [loop, loop] })
  const long = new Array(10_000_000).fill(0)
  const many = Object.fromEntries(Array.from({ length: 50_000 }, (_, i) => [`field ${i}`, i]))
  const mean = {
    get id(): string {
      throw null
    },
  }
  const gone = Proxy.revocable({}, {})
  gone.revoke()
  const all = [
    deep,
    wide,
    loop,
    long,
    many,
    mean,
    gone.proxy,
    Object.create(null),
    new Float64Array(1e7),
    Symbol('no'),
    1n,
  ]
  for (const [i, given] of all.entries()) {
    for (const [at, one] of [given, changed(['height', given]), changed(['parts.0.forms.0.at', given])].entries()) {
      const problems = checkDraft(one)
      expect([i, at, problems.length > 0 && problems.length < 40]).toEqual([i, at, true])
      for (const { message } of problems) expect(message.length).toBeLessThan(2000)
    }
  }
  expect(said({ ...block, parts: long })[0]).toMatch(
    /^parts\.\d+ \| the draft has more than 250,000 values, .* it was too much at parts\[\d+\]$/,
  )
  expect(said(mean)).toEqual([' | the draft can not be read: null'])
  // Many mistakes of one kind take no longer than there are of them.
  const bad = Array.from({ length: 300 }, () => ({ kind: 'box', size: 1, color }))
  const parts = Array.from({ length: 40 }, (_, i) => ({ name: `part ${i}`, material: 'cloth', forms: bad }))
  expect(said({ ...block, parts })).toHaveLength(1)
})

test('one number that is none is told once, and the same mistake everywhere is one line', () => {
  const problems = said(
    changed(
      ['height', NaN],
      ['bones.hip', NaN],
      ['parts.0.forms.0.at', [NaN, 0, 0]],
      ['parts.1.forms.0.colour', '#fff'],
    ),
  )
  expect(problems).toHaveLength(2)
  expect(problems[0]).toMatch(
    /^height \| 3 numbers are NaN: height, bones\.hip, parts\[0\]\.forms\[0\]\.at\[0\]; a sum with something that is not there/,
  )
  expect(problems[1]).toMatch(/no field is called "colour"/)
  expect(said(changed(['height', 1 / 0]))).toEqual([
    expect.stringMatching(/^height \| height is Infinity; .*divided by 0/),
  ])
  const boxes = Array.from({ length: 9 }, () => ({ kind: 'box', size: [0.1, 0.1], color }))
  expect(said(changed(['parts.1.forms', boxes]))).toEqual([
    'parts.1.forms.0.size | parts[1].forms[0].size must be [x, y, z], each from 0.001 to 4 (metres from edge to edge), got [0.1,0.1] (and the same in 8 more places: parts[1].forms[1].size, parts[1].forms[2].size, parts[1].forms[3].size, …)',
  ])
  // A name that is near no other: those there are.
  expect(said(changed(['parts.0.forms.1.moves', { grin: { by: [0, 0, 0] } }]))[0]).toMatch(
    /there is no "grin"; there are .*jaw_drop.*lip_corner_puller_l\/_r/,
  )
})
