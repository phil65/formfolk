// A figure as plain data: what the check says about it, and that one written by hand draws, packs and acts.
import { expect, test } from 'bun:test'
import { buildDraft, checkDraft, checkFigure, type Draft, packFigure, type Part, puppetDraft, SHAPES } from '../src'
import { ACTED_SHAPES, createActor } from '../src/act'
import { diceOf } from '../src/draft'
import { shapeAcross } from '../src/draft/mirror'
import { posed } from '../src/figure'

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
    'parts.0.forms.0.size | parts[0].forms[0].size must be [x, y, z], each from 0 to 4 (metres from edge to edge), got [0.1,0.1]',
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
    'bones.hip | bones.hip 1.2 is not below bones.shoulder 1.14: both are heights over the floor',
  )
  expect(problems[1]).toBe('parts.1.name | parts[0] and parts[1] are both called "skin": put their forms in one')
  expect(problems[2]).toMatch(/^parts\.2\.name \| parts\[2\] is called mouth, a part that is made from face/)
  expect(problems[3]).toMatch(
    /^parts\.2\.forms\.0 \| .*lies on the trunk, and there is none: give the draft a trunk, or take rings/,
  )
  expect(problems[4]).toMatch(/^parts\.2\.forms\.1 \| .*either four corners, or at and size/)
  expect(problems[5]).toMatch(/^parts\.2\.forms\.2\.joints \| .*goes to the joint left_leg twice/)
  expect(problems).toHaveLength(6)
  // A height that is left out counts as what it comes to.
  expect(said({ ...block, bones: { hip: 1.5 } })[0]).toMatch(
    /^bones\.hip \| bones\.hip 1\.5 is not below bones\.shoulder 1\.3/,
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
