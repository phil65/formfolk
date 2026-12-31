// Modular garments (dress, coat, pleats, necklines) and custom `.wear.ts` garment programs.
import { expect, test } from 'bun:test'
import { resolve } from 'node:path'
import {
  buildFigure,
  buildPuppet,
  checkFigure,
  checkPerson,
  checkPieces,
  type CustomGarment,
  type Figure,
  growBody,
  heardBodyOf,
  JOINTS,
  jointsOf,
  layersOf,
  MAX_PIECES,
  nameOfWearProgram,
  NECKS,
  packFigure,
  type Person,
  PERSON_SCHEMA,
  type Piece,
  piecesOf,
  posed,
  POSES,
  readPieces,
  runWearProgram,
  tryWearProgram,
  unpackFigure,
  usualValues,
  WEAR_GUIDE_PARTS,
  WEAR_TEST_PEOPLE,
  wearDice,
  wearGuide,
  type WearFunction,
  type WearOptions,
  type WearProgram,
  wearProgramsOf,
  wearRollOf,
} from '../src'
import * as capeFile from '../examples/wear/cape.wear'
import * as kimonoFile from '../examples/wear/kimono.wear'
import * as pleatedDressFile from '../examples/wear/pleated-dress.wear'
import { model } from './body'
import { wearShownFile } from './format'

const root = resolve(import.meta.dir, '..')
const SLOW = 120_000

const programOfWearFile = (
  name: string,
  file: { default: unknown; options?: WearOptions },
): WearProgram & { options: WearOptions } => ({
  name,
  options: file.options ?? {},
  make: (body, roll, values) =>
    (file.default as WearFunction)(body, wearDice(roll), { ...usualValues(file.options), ...values } as never),
})

const lowestY = (figure: Figure, partName: string, poseName: keyof typeof POSES) => {
  const part = figure.parts.find((one) => one.name === partName)!
  const verts = posed(figure, part, POSES[poseName](figure))
  let low = Infinity
  for (let i = 0; i < verts.length; i += 3) {
    expect(Number.isFinite(verts[i])).toBe(true)
    expect(Number.isFinite(verts[i + 1])).toBe(true)
    expect(Number.isFinite(verts[i + 2])).toBe(true)
    if (verts[i + 1]! < low) low = verts[i + 1]!
  }
  return low
}

// ── Built-in dress, coat, pleats, and necklines ─────────────────────────────

test(
  'dress and coat build cleanly across builds and stay above the floor in stand, stride, sit and squat',
  () => {
    const builds: Person[] = [
      {
        body: { build: 'woman', height: 1.68 },
        wear: [
          { kind: 'dress', neck: 'scoop', length: 0.72, flare: 0.5, pleats: 0.8, belt: '#2b1d16' },
          { kind: 'shoes' },
        ],
      },
      {
        body: { build: 'woman', height: 1.64, chest: 1.24, waist: 1.12, hip: 1.28 },
        wear: [{ kind: 'dress', neck: 'boat', sleeves: 0.8, length: 0.8, flare: 0.4 }, { kind: 'shoes' }],
      },
      {
        body: { build: 'man', height: 1.9 },
        wear: [{ kind: 'shirt' }, { kind: 'trousers' }, { kind: 'coat', length: 0.78, open: false }, { kind: 'boots' }],
      },
      {
        body: { build: 'woman', height: 1.74 },
        wear: [
          { kind: 'shirt', neck: 'square' },
          { kind: 'trousers' },
          { kind: 'coat', length: 0.85, open: true },
          { kind: 'boots' },
        ],
      },
      { body: { build: 'man', height: 1.82 }, wear: [{ kind: 'trousers' }, { kind: 'coat', length: 1, open: true }] },
    ]
    for (const person of builds) {
      expect(checkPerson(person).filter((p) => p.severity === 'error')).toEqual([])
      const figure = buildFigure(person, model)
      expect(checkFigure(figure).filter((p) => p.severity === 'error')).toEqual([])
      const name = person.wear!.some((g) => g.kind === 'dress') ? 'dress' : 'coat'
      for (const pose of ['stand', 'stride', 'sit', 'squat'] as const) {
        expect(lowestY(figure, name, pose), `${name} ${pose}`).toBeGreaterThan(-0.02)
      }
    }
    // Coat tail hangs behind the hips when sitting.
    const coated = buildFigure(
      {
        body: { build: 'man', height: 1.85 },
        wear: [{ kind: 'shirt' }, { kind: 'trousers' }, { kind: 'coat', length: 0.8, open: true }, { kind: 'boots' }],
      },
      model,
    )
    const coat = coated.parts.find((p) => p.name === 'coat')!
    const sit = POSES.sit(coated)
    const sitVerts = posed(coated, coat, sit)
    const hipIdx = JOINTS.indexOf('left_leg')
    const hipZ = jointsOf(coated, sit)[hipIdx * 3 + 2]!
    let minRestY = Infinity
    for (let i = 1; i < coat.positions.length; i += 3) minRestY = Math.min(minRestY, coat.positions[i]!)
    let minRestZ = Infinity
    for (let v = 0; v < coat.positions.length / 3; v++) {
      if (coat.positions[v * 3 + 1]! < minRestY + 0.05) minRestZ = Math.min(minRestZ, coat.positions[v * 3 + 2]!)
    }
    let backHemMaxZ = -Infinity
    for (let v = 0; v < coat.positions.length / 3; v++) {
      if (coat.positions[v * 3 + 1]! < minRestY + 0.05 && coat.positions[v * 3 + 2]! < minRestZ + 0.04) {
        backHemMaxZ = Math.max(backHemMaxZ, sitVerts[v * 3 + 2]!)
      }
    }
    expect(backHemMaxZ).toBeLessThan(hipZ - 0.04)
  },
  SLOW,
)

test(
  'pleats add radial wave detail and subtle fold shading on skirts and dresses',
  () => {
    const smoothSkirt = buildFigure(
      { wear: [{ kind: 'skirt', length: 0.6, flare: 0.5, pleats: 0 }] },
      model,
    ).parts.find((p) => p.name === 'skirt')!
    const pleatedSkirt = buildFigure(
      { wear: [{ kind: 'skirt', length: 0.6, flare: 0.5, pleats: 0.9 }] },
      model,
    ).parts.find((p) => p.name === 'skirt')!
    expect(pleatedSkirt.positions.length).toBeGreaterThan(smoothSkirt.positions.length)
    // Pleated skirt troughs have darker vertex colors than crests.
    const uniqueColors = new Set<string>()
    for (let i = 0; i < pleatedSkirt.colors.length; i += 3) {
      uniqueColors.add(`${pleatedSkirt.colors[i]},${pleatedSkirt.colors[i + 1]},${pleatedSkirt.colors[i + 2]}`)
    }
    expect(uniqueColors.size).toBeGreaterThan(2)
  },
  SLOW,
)

test(
  'all seven necklines build distinct geometry, and round necks sit close to the nape on heavy bodies',
  () => {
    const counts = new Map<string, number>()
    for (const neck of NECKS) {
      const fig = buildFigure({ body: { build: 'woman' }, wear: [{ kind: 'shirt', neck, sleeves: 0.35 }] }, model)
      const shirt = fig.parts.find((p) => p.name === 'shirt')!
      expect(shirt.positions.length).toBeGreaterThan(300)
      expect(shirt.positions.every(Number.isFinite)).toBe(true)
      counts.set(neck, shirt.positions.length)
    }
    expect(new Set(counts.values()).size).toBeGreaterThanOrEqual(4)

    // Heavy body crew neck stays close to the neck skin (no large nape standoff).
    const heavy: Person = {
      body: { build: 'man', chest: 1.32, waist: 1.24, neck: 0.46 },
      wear: [{ kind: 'shirt', neck: 'crew' }],
    }
    const { facts } = growBody(heavy, model)
    const shirt = buildFigure(heavy, model).parts.find((p) => p.name === 'shirt')!
    const neckY = facts.skeleton.joints.find((j) => j.name === 'neck')!.rest[1]
    let minBackDist = Infinity
    for (let i = 0; i < shirt.positions.length; i += 3) {
      if (
        shirt.positions[i + 1]! > neckY - 0.04 &&
        shirt.positions[i + 2]! < -0.02 &&
        Math.abs(shirt.positions[i]!) < 0.04
      ) {
        minBackDist = Math.min(minBackDist, Math.abs(shirt.positions[i + 2]!))
      }
    }
    expect(minBackDist).toBeLessThan(0.14)
  },
  SLOW,
)

test('layersOf puts sweaters, jackets and coats over dresses and bottoms, and keeps custom garments in place', () => {
  const ordered = layersOf([
    { kind: 'coat', open: true },
    { kind: 'dress' },
    { kind: 'custom', from: 'cape.wear.ts' },
    { kind: 'boots' },
  ])
  expect(ordered.map(({ garment }) => garment.kind)).toEqual(['boots', 'dress', 'coat', 'custom'])
})

// ── checkPerson for dress, coat, pleats, necklines, and custom .wear.ts ─────

test('checkPerson accepts dress, coat, pleats, new necklines and custom .wear.ts, and explains mistakes', () => {
  const ok: Person[] = [
    {
      wear: [
        { kind: 'dress', neck: 'square', belt: '#2b1d16', pleats: 0.7 },
        { kind: 'coat', open: true },
      ],
    },
    { wear: [{ kind: 'shirt', neck: 'boat' }, { kind: 'skirt', pleats: 0.5 }, { kind: 'shoes' }] },
    { wear: [{ kind: 'custom', from: 'cape.wear.ts', color: '#6e2b33', values: { length: 0.7, clasp: true } }] },
    {
      wear: [
        { kind: 'custom', from: 'wear/cape.wear.ts' },
        { kind: 'custom', from: 'wear/kimono.wear.ts' },
      ],
    },
  ]
  for (const person of ok) expect(checkPerson(person)).toEqual([])

  const errs = (given: unknown) => checkPerson(given).map((p) => p.message)
  expect(errs({ wear: [{ kind: 'trousers', pleats: 0.5 }] })[0]).toMatch(/only a skirt or dress has pleats/)
  expect(errs({ wear: [{ kind: 'dress' }, { kind: 'skirt' }] })[0]).toMatch(/only one skirt or dress/)
  expect(errs({ wear: [{ kind: 'coat' }, { kind: 'dress' }] })[0]).toMatch(/put the dress first/)
  expect(errs({ wear: [{ kind: 'coat', open: true }] })[0]).toMatch(/an open coat with nothing under it/)
  expect(errs({ wear: [{ from: 'cape.wear.ts' }] })[0]).toMatch(/needs kind: custom/)
  expect(errs({ wear: [{ kind: 'cape.wear.ts' }] })[0]).toMatch(/written with kind: custom and from/)
  expect(errs({ wear: [{ kind: 'custom' }] })[0]).toMatch(/needs from, the file of a garment program/)
  expect(errs({ wear: [{ kind: 'custom', from: 'cape.ts' }] })[0]).toMatch(/ends in \.wear\.ts: write cape\.wear\.ts/)
  expect(errs({ wear: [{ kind: 'custom', from: 'a\\cape.wear.ts' }] })[0]).toMatch(/written with \//)
  expect(errs({ wear: [{ kind: 'custom', from: 'cape.wear.ts', length: 0.8 }] })[0]).toMatch(/goes into values/)
  expect(errs({ wear: [{ kind: 'custom', from: 'cape.wear.ts', values: { bad: [1], tint: null } }] })).toEqual([
    expect.stringMatching(/must be a text, a number, true or false/),
    expect.stringMatching(/in YAML a # starts a comment/),
  ])
  expect(
    errs({
      wear: [
        { kind: 'custom', from: 'cape.wear.ts' },
        { kind: 'custom', from: 'cape.wear.ts' },
      ],
    })[0],
  ).toMatch(/cape\.wear\.ts twice/)
  expect(
    wearProgramsOf({
      wear: [
        { kind: 'shirt' },
        { kind: 'custom', from: 'wear/cape.wear.ts', color: '#112233', values: { length: 0.8 } },
      ],
    }),
  ).toEqual([
    { index: 1, from: 'wear/cape.wear.ts', name: 'cape', color: '#112233', fit: 0.3, values: { length: 0.8 } },
  ])
  expect(nameOfWearProgram('a/b/pleated-dress.wear.ts')).toBe('pleated-dress')
  // Schema contains dress and custom garment entries.
  const wearItems = (
    PERSON_SCHEMA as { properties: { wear: { items: { anyOf: { properties: { kind: { enum: string[] } } }[] } } } }
  ).properties.wear.items.anyOf
  expect(wearItems.flatMap((one) => one.properties.kind.enum)).toEqual(
    expect.arrayContaining(['dress', 'coat', 'custom']),
  )
})

// ── checkPieces ─────────────────────────────────────────────────────────────

test('checkPieces validates Piece[] with helpful messages and bounds', () => {
  const { facts } = growBody({}, model)
  for (const kind of [
    'shirt',
    'sweater',
    'jacket',
    'coat',
    'trousers',
    'skirt',
    'dress',
    'shoes',
    'boots',
    'sandals',
  ] as const) {
    expect(checkPieces(piecesOf({ kind }, facts)), kind).toEqual([])
  }
  expect(
    checkPieces([
      {
        type: 'cut',
        color: '#2f5d62',
        from: [{ limb: 'torso', level: [0, 0.86] }],
        out: 0.005,
        ease: [{ in: { limb: 'torso', level: [0.6, 0.2] }, out: 0.02 }],
        hang: [{ level: 1.2, out: 0.02, spread: 0.05, pleats: { count: 16, depth: 0.015, sharp: 0.8 } }],
      },
      {
        type: 'solid',
        color: '#c9a13a',
        shape: { disc: 0.012 },
        at: { limb: 'torso', along: 0.1, around: 0 },
        out: 0.003,
      },
      { type: 'sole', color: '#1c1c1c', side: 'left', height: 0.025, welt: 0.02, out: 0.004, edge: 0.005 },
    ]),
  ).toEqual([])

  expect(checkPieces(null)[0]!.message).toMatch(/must return a list of pieces/)
  expect(checkPieces([])[0]!.message).toMatch(/pieces list is empty/)
  expect(checkPieces(Array(MAX_PIECES + 1).fill({ type: 'cut' }))[0]!.message).toMatch(/too many pieces/)
  expect(checkPieces([{ type: 'mesh' }])[0]!.message).toMatch(/must be "cut", "sole" or "solid"/)
  expect(checkPieces([{ type: 'cut', color: 'navy', from: [{ limb: 'torso' }], out: 0.005 }])[0]!.message).toMatch(
    /for navy "#2f3e55"/,
  )
  expect(checkPieces([{ type: 'cut', color: '#112233', from: [{ limb: 'chest' }], out: 0.005 }])[0]!.message).toMatch(
    /must be one of "torso"/,
  )
  expect(
    checkPieces([{ type: 'cut', color: '#112233', from: [{ limb: 'torso', level: [0.8, 0.2] }], out: 0.005 }])[0]!
      .message,
  ).toMatch(/from < to/)
  expect(
    checkPieces([
      {
        type: 'cut',
        color: '#112233',
        from: [{ limb: 'torso' }],
        out: 0.005,
        hang: [{ level: 1.2, out: 0.02, pleats: { count: 100, depth: 0.01 } }],
      },
    ])[0]!.message,
  ).toMatch(/integer from 1 to 48/)

  // Hostile getter & revoked proxy never escape.
  const trap = [
    {
      get type() {
        throw new Error('boom')
      },
    },
  ]
  expect(checkPieces(trap)[0]!.message).toMatch(/pieces can not be read: boom/)
  const rev = Proxy.revocable([], {})
  rev.revoke()
  expect(checkPieces(rev.proxy)).toHaveLength(1)
})

// ── heardBodyOf, runWearProgram, buildFigure({ wear }), tryWearProgram ──────

test(
  'heardBodyOf, runWearProgram and buildFigure({ wear }) run custom garments cleanly and catch errors',
  async () => {
    const { facts } = growBody({ name: 'Anna', seed: 7, body: { build: 'woman', height: 1.68 } }, model)
    const entry: CustomGarment = { kind: 'custom', from: 'cape.wear.ts', color: '#6e2b33', values: { length: 0.7 } }
    const heard = heardBodyOf(facts, { name: 'Anna', seed: 7, body: { build: 'woman', height: 1.68 } }, entry)
    expect(heard.name).toBe('Anna')
    expect(heard.build).toBe('woman')
    expect(heard.height).toBeCloseTo(1.68, 2)
    expect(heard.levels.waist).toBe(0.6)
    expect(heard.levels.knee).toBeGreaterThan(1)
    expect(heard.levels.ankle).toBeGreaterThan(heard.levels.knee)
    expect(heard.garment.color).toBe('#6e2b33')
    expect(heard.given).toEqual(['color', 'values.length'])
    expect(wearRollOf({ seed: 7 }, 'cape')('clasp')).toBe(wearRollOf({ seed: 7 }, 'cape')('clasp'))

    // Async program via runWearProgram.
    const cape = programOfWearFile('cape', capeFile)
    const asyncCape: WearProgram = { name: 'cape', make: async (...args) => cape.make(...args) }
    const person: Person = {
      name: 'Ada',
      body: { build: 'woman', height: 1.68 },
      wear: [
        { kind: 'shirt' },
        { kind: 'trousers' },
        { kind: 'custom', from: 'cape.wear.ts', color: '#6e2b33' },
        { kind: 'shoes' },
      ],
    }
    const dressed = await runWearProgram(asyncCape, person, model)
    expect(dressed.problems).toEqual([])
    if (!dressed.figure) throw new Error('expected dressed figure')
    expect(dressed.part.name).toBe('cape')
    expect(dressed.figure.parts.some((p) => p.name === 'cape')).toBe(true)

    // Synchronous buildFigure works with both pre-built Piece[] and a sync WearProgram.
    const byPieces = buildFigure(person, model, { wear: { 'cape.wear.ts': dressed.pieces } })
    const byProgram = buildFigure(person, model, { wear: { 'cape.wear.ts': cape } })
    expect(byPieces.parts.map((p) => p.name)).toEqual(byProgram.parts.map((p) => p.name))

    // Missing custom program or async program in sync buildFigure throws a helpful error.
    expect(() => buildFigure(person, model)).toThrow(/wears a garment program, cape\.wear\.ts.*wearProgramsOf/)
    expect(() => buildFigure(person, model, { wear: { 'cape.wear.ts': asyncCape } })).toThrow(/returned a Promise/)

    // Failing or invalid wear programs return structured WearProblem without throwing.
    const errWithLine = Object.assign(new Error('bad sleeve'), { line: 19 })
    const failed = await runWearProgram({ name: 'bad', make: () => Promise.reject(errWithLine) }, {}, model)
    expect(failed.figure).toBeUndefined()
    expect(failed.problems[0]).toMatchObject({ line: 19, severity: 'error' })
    expect(failed.problems[0]!.message).toContain('in line 19: bad sleeve')

    const empty = await runWearProgram({ name: 'empty', make: () => undefined }, {}, model)
    expect(empty.problems[0]!.message).toMatch(/gave nothing/)

    const badPieces = await runWearProgram({ name: 'bad', make: () => [{ type: 'wrong' }] }, {}, model)
    expect(badPieces.problems[0]!.path).toEqual([0, 'type'])
  },
  SLOW,
)

test(
  'tryWearProgram passes all three example .wear.ts files across bodies and option ends',
  async () => {
    for (const [name, file] of [
      ['cape', capeFile],
      ['pleated-dress', pleatedDressFile],
      ['kimono', kimonoFile],
    ] as const) {
      const prog = programOfWearFile(name, file)
      const trial = await tryWearProgram(prog, model, { options: prog.options, people: WEAR_TEST_PEOPLE.slice(0, 3) })
      expect(trial.fine, trial.text).toBe(true)
      expect(trial.text).toMatch(new RegExp(`^${name}: 3 bodies, .* nothing to fix`))
    }
    // Failing program reports grouped diagnostics.
    const broken = await tryWearProgram(
      {
        name: 'oops',
        make: (_, __, { bad }) => {
          if (bad) throw new Error('broken')
          return [{ type: 'cut', color: '#3b4a5e', from: [{ limb: 'torso', level: [0.1, 0.5] }], out: 0.005 }]
        },
      },
      model,
      { options: { bad: { type: 'boolean', default: false } }, people: WEAR_TEST_PEOPLE.slice(0, 2) },
    )
    expect(broken.fine).toBe(false)
    expect(broken.text).toMatch(/2 with something to fix/)
  },
  SLOW,
)

// ── Puppet support and pack/unpack roundtrip ────────────────────────────────

test(
  'puppets build dress and coat cleanly, warn on pleats/custom, and natural figures roundtrip through packFigure',
  async () => {
    const puppetDress: Person = {
      look: 'puppet',
      wear: [
        { kind: 'dress', neck: 'scoop', belt: '#2b1d16', length: 0.6 },
        { kind: 'coat', open: true, length: 0.75 },
        { kind: 'boots' },
      ],
    }
    expect(checkPerson(puppetDress)).toEqual([])
    const pFig = buildPuppet(puppetDress)
    expect(checkFigure(pFig).filter((p) => p.severity === 'error')).toEqual([])
    expect(pFig.parts.map((p) => p.name)).toEqual(expect.arrayContaining(['dress', 'coat', 'boots']))

    // Puppet warns on pleats and custom .wear.ts.
    const notes = checkPerson({
      look: 'puppet',
      wear: [
        { kind: 'skirt', pleats: 0.7 },
        { kind: 'custom', from: 'cape.wear.ts' },
      ],
    })
    expect(notes.map((n) => n.message)).toEqual([
      expect.stringMatching(/pleats does not show on a puppet/),
      expect.stringMatching(/custom \.wear\.ts garments work on natural bodies/),
    ])

    // packFigure / unpackFigure roundtrip with dress, coat, pleated skirt, and custom cape.
    const cape = programOfWearFile('cape', capeFile)
    const packedPeople: { person: Person; wear?: Record<string, WearProgram> }[] = [
      {
        person: {
          name: 'Dress',
          wear: [{ kind: 'dress', pleats: 0.8, belt: '#2b1d16', neck: 'square' }, { kind: 'shoes' }],
        },
      },
      {
        person: {
          name: 'Coat',
          wear: [
            { kind: 'shirt', neck: 'boat' },
            { kind: 'trousers' },
            { kind: 'coat', open: true, length: 0.8 },
            { kind: 'boots' },
          ],
        },
      },
      {
        person: {
          name: 'Cape',
          wear: [{ kind: 'shirt' }, { kind: 'trousers' }, { kind: 'custom', from: 'cape.wear.ts' }],
        },
        wear: { 'cape.wear.ts': cape },
      },
    ]
    for (const { person, wear } of packedPeople) {
      const fig = buildFigure(person, model, wear ? { wear } : undefined)
      const back = unpackFigure(packFigure(fig))
      expect(back.parts.map((p) => p.name)).toEqual(fig.parts.map((p) => p.name))
      expect(back.skeleton.skinning.length).toBe(fig.skeleton.skinning.length)
      expect(checkFigure(back).filter((p) => p.severity === 'error')).toEqual([])
    }
  },
  SLOW,
)

// ── Guide freshness ─────────────────────────────────────────────────────────

test('docs/wear.md and src/wear/shown.ts are up to date', async () => {
  // Else: bun scripts/format.ts
  expect(await Bun.file(`${root}/src/wear/shown.ts`).text()).toBe(await wearShownFile(root))
  const guide = wearGuide()
  expect(await Bun.file(`${root}/docs/wear.md`).text()).toBe(guide)
  expect(WEAR_GUIDE_PARTS.map((part) => wearGuide(part)).join('\n')).toBe(guide)
  expect(guide).toContain('cape.wear.ts')
  expect(guide).toContain('HeardBody')
  expect(guide).not.toMatch(/undefined|\[object/)
})

// ── Cross-review regression tests (all 11 findings) ─────────────────────────

test('scripts/shot.ts refuses arbitrary .wear.ts paths outside examples/wear/ unless passed via --wear', async () => {
  const shot = resolve(root, 'scripts/shot.ts')
  for (const from of ['../evil.wear.ts', '/tmp/evil.wear.ts']) {
    const proc = Bun.spawn(
      ['bun', shot, JSON.stringify({ wear: [{ kind: 'custom', from }] }), '--out', '/tmp/should-not-write.png'],
      { stdout: 'pipe', stderr: 'pipe' },
    )
    const code = await proc.exited
    const errText = await new Response(proc.stderr).text()
    expect(code).toBe(2)
    expect(errText).toContain('Refusing to import custom garment program')
  }
})

test(
  'TOCTOU mutable getters are snapshotted once and cannot bypass checkPieces or smooth bounds',
  async () => {
    let reads = 0
    const mutable: Record<string, unknown> = {
      type: 'cut',
      color: '#3b4a5e',
      from: [{ limb: 'torso', level: [0.1, 0.5] }],
      out: 0.005,
      get smooth() {
        reads++
        return reads === 1 ? 0 : Number.POSITIVE_INFINITY
      },
    }
    const { pieces, problems } = readPieces([mutable])
    expect(problems).toEqual([])
    expect(reads).toBe(1)
    expect((pieces![0] as { smooth?: number }).smooth).toBe(0)

    // Direct buildFigure with a mutable getter piece reads it only once and never hangs.
    let buildReads = 0
    const mutable2: Record<string, unknown> = {
      type: 'cut',
      color: '#3b4a5e',
      from: [{ limb: 'torso', level: [0.1, 0.5] }],
      out: 0.005,
      get smooth() {
        buildReads++
        return buildReads === 1 ? 2 : 999_999
      },
    }
    const fig = buildFigure({ wear: [{ kind: 'custom', from: 'snap.wear.ts' }] }, model, {
      wear: { 'snap.wear.ts': [mutable2 as unknown as Piece] },
    })
    expect(buildReads).toBe(1)
    expect(fig.parts.some((p) => p.name === 'snap')).toBe(true)

    // Same through runWearProgram.
    let progReads = 0
    const res = await runWearProgram(
      {
        name: 'snap',
        make: () => [
          {
            type: 'cut',
            color: '#3b4a5e',
            from: [{ limb: 'torso', level: [0.1, 0.5] }],
            out: 0.005,
            get smooth() {
              progReads++
              return progReads === 1 ? 2 : Number.POSITIVE_INFINITY
            },
          },
        ],
      },
      { wear: [] },
      model,
    )
    expect(res.problems).toEqual([])
    expect(progReads).toBe(1)
  },
  SLOW,
)

test(
  'a program named "skin" producing 0 triangles fails instead of matching the body skin part',
  async () => {
    const res = await runWearProgram(
      {
        name: 'skin',
        make: () => [{ type: 'cut', color: '#3b4a5e', from: [{ limb: 'torso', level: [8.5, 8.9] }], out: 0.005 }],
      },
      { wear: [] },
      model,
    )
    expect(res.figure).toBeUndefined()
    expect(res.problems[0]!.message).toMatch(/produced no visible triangles/)
  },
  SLOW,
)

test(
  'direct buildFigure enforces the 40,000-vertex custom garment limit',
  () => {
    const many: Piece[] = Array.from({ length: 25 }, () => ({
      type: 'cut',
      color: '#3b4a5e',
      from: [
        { limb: 'torso', level: [0, 0.9] },
        { limb: 'arm', along: [0, 0.9] },
      ],
      out: 0.005,
    }))
    expect(() =>
      buildFigure({ wear: [{ kind: 'custom', from: 'huge.wear.ts' }] }, model, { wear: { 'huge.wear.ts': many } }),
    ).toThrow(/limit 40,000/)
  },
  SLOW,
)

test('sparse arrays are rejected by checkPieces (never skipped by .every/.forEach)', () => {
  const sparseBox = new Array(3)
  expect(
    checkPieces([
      {
        type: 'solid',
        color: '#112233',
        shape: { box: sparseBox },
        at: { limb: 'torso', along: 0.2, around: 0 },
        out: 0.005,
      },
    ])[0]!.message,
  ).toMatch(/must be \[width, height, depth\]/)

  const sparseFrom = new Array(1)
  expect(checkPieces([{ type: 'cut', color: '#112233', from: sparseFrom, out: 0.005 }])[0]!.message).toMatch(
    /must be a region/,
  )

  const sparseLevel = new Array(2)
  expect(
    checkPieces([{ type: 'cut', color: '#112233', from: [{ limb: 'torso', level: sparseLevel }], out: 0.005 }])[0]!
      .message,
  ).toMatch(/must be \[from, to\]/)
})

test('a rejecting async wear program inside sync buildFigure causes no unhandled rejection', async () => {
  const unhandled: unknown[] = []
  const onReject = (reason: unknown) => unhandled.push(reason)
  process.on('unhandledRejection', onReject)
  try {
    const badAsync: WearProgram = {
      name: 'rej',
      make: () => Promise.reject(new Error('async boom')),
    }
    expect(() =>
      buildFigure({ wear: [{ kind: 'custom', from: 'rej.wear.ts' }] }, model, { wear: { 'rej.wear.ts': badAsync } }),
    ).toThrow(/returned a Promise/)
    await new Promise((r) => setTimeout(r, 20))
    expect(unhandled).toEqual([])
  } finally {
    process.off('unhandledRejection', onReject)
  }
})

test(
  'a long jacket clears a full-length, fully flared skirt (hang records spread envelope)',
  () => {
    const fig = buildFigure(
      {
        wear: [
          { kind: 'skirt', length: 1, flare: 1 },
          { kind: 'jacket', length: 1 },
        ],
      },
      model,
    )
    const skirt = fig.parts.find((p) => p.name === 'skirt')!
    const jacket = fig.parts.find((p) => p.name === 'jacket')!
    const maxR = (part: typeof skirt, y0: number, y1: number) => {
      let most = 0
      for (let i = 0; i < part.positions.length; i += 3) {
        const y = part.positions[i + 1]!
        if (y >= y0 && y <= y1) most = Math.max(most, Math.hypot(part.positions[i]!, part.positions[i + 2]!))
      }
      return most
    }
    expect(maxR(jacket, 0.68, 0.72)).toBeGreaterThan(maxR(skirt, 0.68, 0.72) + 0.01)
  },
  SLOW,
)

test(
  'a full-length dress (length: 1, even barefoot with max flare and pleats) clears the floor in squat',
  () => {
    for (const wear of [[{ kind: 'dress', length: 1 }], [{ kind: 'dress', length: 1, flare: 1, pleats: 1 }]] as const) {
      const fig = buildFigure({ wear: [...wear] }, model)
      for (const pose of ['stand', 'stride', 'sit', 'squat'] as const) {
        expect(lowestY(fig, 'dress', pose), `${JSON.stringify(wear)} ${pose}`).toBeGreaterThanOrEqual(0)
      }
    }
  },
  SLOW,
)

test(
  'pleat sinusoidal and triangular waves are phase-aligned so sharp: 0.5 preserves full peak-to-trough depth',
  () => {
    const amplitudeAt = (sharp: number) => {
      const piece: Piece = {
        type: 'cut',
        color: '#2f5d62',
        from: [
          { limb: 'torso', level: [0.6, 0.86] },
          { limb: 'leg', level: [0, 0.86] },
        ],
        out: 0.005,
        hang: [
          { level: 1.0, out: 0.02, pleats: { count: 12, depth: 0.01, sharp } },
          { level: 1.25, out: 0.02, pleats: { count: 12, depth: 0.02, sharp } },
        ],
      }
      const fig = buildFigure({ wear: [{ kind: 'custom', from: 'pleat.wear.ts' }] }, model, {
        wear: { 'pleat.wear.ts': [piece] },
      })
      const part = fig.parts.find((p) => p.name === 'pleat')!
      let minY = Infinity
      for (let i = 1; i < part.positions.length; i += 3) minY = Math.min(minY, part.positions[i]!)
      // Measure local crest-minus-trough radial swing along the bottom ring.
      const ring: { theta: number; r: number }[] = []
      const hipZ = fig.skeleton.joints.find((j) => j.name === 'hips')!.rest[2]
      for (let i = 0; i < part.positions.length; i += 3) {
        if (Math.abs(part.positions[i + 1]! - minY) < 0.005) {
          const x = part.positions[i]!
          const z = part.positions[i + 2]! - hipZ
          ring.push({ theta: Math.atan2(x, z), r: Math.hypot(x, z) })
        }
      }
      ring.sort((a, b) => a.theta - b.theta)
      // Compare front sector (±30°) max vs min radius so body ellipse ellipticity doesn't skew measurement.
      const front = ring.filter((p) => Math.abs(p.theta) < Math.PI / 6)
      const maxR = Math.max(...front.map((p) => p.r))
      const minR = Math.min(...front.map((p) => p.r))
      return maxR - minR
    }
    for (const sharp of [0, 0.5, 1]) {
      expect(amplitudeAt(sharp), `sharp=${sharp}`).toBeGreaterThan(0.017)
    }
  },
  SLOW,
)

test('duplicate hang ring levels are rejected by checkPieces and throwing program.name never rejects runWearProgram', async () => {
  const dup = checkPieces([
    {
      type: 'cut',
      color: '#3b4a5e',
      from: [{ limb: 'torso', level: [0.6, 0.86] }],
      out: 0.005,
      hang: [
        { level: 1, out: 0.03 },
        { level: 1, out: 0.03 },
      ],
    },
  ])
  expect(dup[0]!.message).toMatch(/strictly greater than/)

  const badNameProgram = {
    get name(): string {
      throw new Error('hostile name')
    },
    make: () => [],
  } as unknown as WearProgram
  const res = await runWearProgram(badNameProgram, {}, model)
  expect(res.figure).toBeUndefined()
  expect(res.problems[0]!.message).toContain('hostile name')
})
