// Modular garments (dress, coat, pleats, necklines) and custom `.wear.ts` garment programs.
import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import blocksFigure, { options as blocksOptions } from '../examples/figures/blocks.figure.js'
import capeWear, { options as capeOptions } from '../examples/wear/cape.wear.js'
import kimonoWear from '../examples/wear/kimono.wear.js'
import pleatedDressWear from '../examples/wear/pleated-dress.wear.js'
import {
  buildFigure,
  buildPuppet,
  checkFigure,
  checkPerson,
  checkPieces,
  type CustomGarment,
  type Figure,
  figureDice,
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
  type Region,
  piecesOf,
  posed,
  POSES,
  readPieces,
  runProgram,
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
  expect(checkPieces([{ type: 'cut', color: '#112233', from: sparseFrom, out: 0.005 }])[0]!.message).toMatch(/sparse/)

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

// ── Second cross-review regressions (H1-H2, M1-M9, L1-L4) ────────────────────

test('H1 + L1: mutable arrays cannot grow past MAX_PIECES and inherited prototype indices on sparse arrays are rejected', () => {
  const validSolid = {
    type: 'solid',
    color: '#112233',
    shape: { disc: 0.01 },
    at: { limb: 'torso', along: 0.2, around: 0 },
    out: 0.005,
  }
  // Mutating array: element getter pushes 80 items during iteration, yet snapArray caps reads at the initial length.
  const sneaky: unknown[] = []
  Object.defineProperty(sneaky, 0, {
    enumerable: true,
    configurable: true,
    get() {
      for (let k = 0; k < 80; k++) sneaky.push(validSolid)
      return validSolid
    },
  })
  const snapped = readPieces(sneaky)
  expect(snapped.problems).toEqual([])
  expect(snapped.pieces!.length).toBe(1)

  // Proxy whose length flips between 0 and 80 across reads: read once so it never passes with an empty snapshot.
  let lenReads = 0
  const proxyArr = new Proxy([validSolid], {
    get(target, prop, recv) {
      if (prop === 'length') return lenReads++ === 0 ? 0 : 80
      return Reflect.get(target, prop, recv)
    },
  })
  expect(checkPieces(proxyArr).length).toBeGreaterThan(0)

  // Inherited prototype index on a sparse array must still be rejected via Object.hasOwn.
  const proto = Object.create(Array.prototype) as Record<number, number>
  proto[0] = 0.05
  proto[1] = 0.05
  proto[2] = 0.05
  const sparseBox = new Array(3)
  Object.setPrototypeOf(sparseBox, proto)
  const probs = checkPieces([
    {
      type: 'solid',
      color: '#112233',
      shape: { box: sparseBox },
      at: { limb: 'torso', along: 0.2, around: 0 },
      out: 0.005,
    },
  ])
  expect(probs[0]!.message).toMatch(/sparse/)
})

test('H2: example .wear.ts programs clamp out-of-range options and shot.ts rejects out-of-range values before execution', () => {
  const { facts } = growBody({}, model)
  const heard = heardBodyOf(facts, {}, {})
  const dice = wearDice(wearRollOf({}, 'cape'))
  const capePieces = capeWear(heard, dice, { length: 1000, flare: 500, clasp: true })
  expect(checkPieces(capePieces)).toEqual([])
  const dressPiecesOut = pleatedDressWear(heard, dice, {
    neck: 'crew',
    sleeves: 99,
    length: 1000,
    pleats: 9999,
    belt: 'none',
  })
  expect(checkPieces(dressPiecesOut)).toEqual([])
  const kimonoPieces = kimonoWear(heard, dice, { length: 1000, sleeves: -50, obiColor: '#a8333a' })
  expect(checkPieces(kimonoPieces)).toEqual([])

  // scripts/shot.ts must reject out-of-range option values with exit code 2 before calling the program.
  const shot = Bun.spawnSync(
    [
      'bun',
      'scripts/shot.ts',
      '{wear: [{kind: custom, from: cape.wear.ts, values: {length: 1000}}]}',
      '--out',
      join(tmpdir(), 'shot-should-fail.png'),
    ],
    { cwd: resolve(import.meta.dir, '..'), stderr: 'pipe', stdout: 'pipe' },
  )
  expect(shot.exitCode).toBe(2)
  expect(shot.stderr.toString()).toContain(`from ${capeOptions.length.minimum} to ${capeOptions.length.maximum}`)
})

test('M1: scripts/shot.ts refuses symlinks inside examples/wear/ that escape outside the directory', () => {
  const repoRoot = resolve(import.meta.dir, '..')
  const tmpDir = mkdtempSync(join(tmpdir(), 'formfolk-symlink-'))
  const outsideFile = join(tmpDir, 'escape.wear.ts')
  writeFileSync(outsideFile, 'export default function () { throw new Error("ESCAPE_EXECUTED") }\n')
  const linkName = `_tmp_escape_${Date.now()}.wear.ts`
  const linkPath = join(repoRoot, 'examples', 'wear', linkName)
  try {
    symlinkSync(outsideFile, linkPath)
    const shot = Bun.spawnSync(
      ['bun', 'scripts/shot.ts', `{wear: [{kind: custom, from: ${linkName}}]}`, '--out', join(tmpDir, 'out.png')],
      { cwd: repoRoot, stderr: 'pipe', stdout: 'pipe' },
    )
    expect(shot.exitCode).toBe(2)
    expect(shot.stderr.toString()).toContain('Refusing to import')
    expect(shot.stderr.toString()).not.toContain('ESCAPE_EXECUTED')
  } finally {
    rmSync(linkPath, { force: true })
    rmSync(tmpDir, { recursive: true, force: true })
  }
})

test(
  'M2: closed jackets and coats clear flared and pleated skirts in every angular sector on Bruno and Average',
  () => {
    const bruno = WEAR_TEST_PEOPLE.find((p) => p.who === 'Bruno')!.person
    const checkClearance = (person: Person, outerName: 'jacket' | 'coat') => {
      const fig = buildFigure(person, model)
      const skirt = fig.parts.find((p) => p.name === 'skirt')!
      const outer = fig.parts.find((p) => p.name === outerName)!
      const hipZ = fig.skeleton.joints.find((j) => j.name === 'hips')!.rest[2]
      const levels = outerName === 'coat' ? [0.8, 0.7, 0.6, 0.5, 0.4, 0.3] : [0.85, 0.75]
      for (const y of levels) {
        for (let s = 0; s < 32; s++) {
          const a0 = -Math.PI + (s / 32) * 2 * Math.PI
          const a1 = -Math.PI + ((s + 1) / 32) * 2 * Math.PI
          let rSk = 0
          let rOut = 0
          for (let i = 0; i < skirt.positions.length; i += 3) {
            if (Math.abs(skirt.positions[i + 1]! - y) > 0.03) continue
            const dx = skirt.positions[i]!
            const dz = skirt.positions[i + 2]! - hipZ
            const a = Math.atan2(dx, dz)
            if (a >= a0 && a < a1) rSk = Math.max(rSk, Math.hypot(dx, dz))
          }
          for (let i = 0; i < outer.positions.length; i += 3) {
            if (Math.abs(outer.positions[i + 1]! - y) > 0.03) continue
            const dx = outer.positions[i]!
            const dz = outer.positions[i + 2]! - hipZ
            const a = Math.atan2(dx, dz)
            if (a >= a0 && a < a1) rOut = Math.max(rOut, Math.hypot(dx, dz))
          }
          if (rSk > 0 && rOut > 0) expect(rOut - rSk).toBeGreaterThan(0.005)
        }
      }
    }
    checkClearance(
      {
        ...bruno,
        wear: [
          { kind: 'skirt', length: 1, flare: 1 },
          { kind: 'jacket', length: 1 },
        ],
      },
      'jacket',
    )
    checkClearance(
      {
        wear: [
          { kind: 'skirt', length: 1, flare: 1, pleats: 1 },
          { kind: 'coat', length: 1, open: false },
        ],
      },
      'coat',
    )
  },
  SLOW,
)

test(
  'M3: barefoot skirts and dresses clear the floor in squat across all test bodies (including Heavy & Anna)',
  () => {
    for (const tp of WEAR_TEST_PEOPLE) {
      const base = { ...tp.person, wear: [] }
      for (const garment of [
        { kind: 'skirt', length: 1 },
        { kind: 'dress', length: 1 },
        { kind: 'dress', length: 1, flare: 1, pleats: 1 },
        { kind: 'dress', length: 0.5, flare: 1, pleats: 1 },
      ] as const) {
        const fig = buildFigure({ ...base, wear: [garment] }, model)
        expect(lowestY(fig, garment.kind, 'squat'), `${tp.who} ${JSON.stringify(garment)}`).toBeGreaterThanOrEqual(0)
      }
    }
  },
  SLOW,
)

test('M4: barefoot puppet coats and dresses stay above the floor in stand, stride, sit and squat', () => {
  for (const garment of [
    { kind: 'coat', length: 1, open: false },
    { kind: 'coat', length: 1, open: true },
    { kind: 'dress', length: 1, flare: 1 },
  ] as const) {
    const fig = buildFigure({ look: 'puppet', wear: [garment] })
    for (const pose of ['stand', 'stride', 'sit', 'squat'] as const) {
      expect(lowestY(fig, garment.kind, pose), `puppet ${JSON.stringify(garment)} ${pose}`).toBeGreaterThanOrEqual(0)
    }
  }
})

test(
  'M5 + M6: runWearProgram rejects non-natural looks and resolves exact custom paths / ambiguous basenames cleanly',
  async () => {
    const validProg: WearProgram = {
      name: 'x',
      make: () => [{ type: 'cut', color: '#3b4a5e', from: [{ limb: 'torso', level: [0.1, 0.5] }], out: 0.005 }],
    }
    const puppetRes = await runWearProgram(validProg, { look: 'puppet' }, model)
    expect(puppetRes.figure).toBeUndefined()
    expect(puppetRes.problems[0]!.message).toMatch(/natural bodies/)

    const figProgRes = await runWearProgram(validProg, { look: 'blocks.figure.ts' }, model)
    expect(figProgRes.figure).toBeUndefined()
    expect(figProgRes.problems[0]!.message).toMatch(/natural bodies/)

    // Exact match `x.wear.ts` wins over earlier `a/x.wear.ts` sharing the basename `x`.
    let sawColor = ''
    const exactProg: WearProgram = {
      name: 'x',
      make: (b) => {
        sawColor = b.garment.color
        return [{ type: 'cut', color: b.garment.color, from: [{ limb: 'torso', level: [0.1, 0.5] }], out: 0.005 }]
      },
    }
    const personTwo: Person = {
      wear: [
        { kind: 'custom', from: 'a/x.wear.ts', color: '#ff0000' },
        { kind: 'custom', from: 'x.wear.ts', color: '#00ff00' },
      ],
    }
    const otherPiece: Piece[] = [
      { type: 'cut', color: '#ff0000', from: [{ limb: 'arm', side: 'left', along: [0.1, 0.4] }], out: 0.005 },
    ]
    const exactRes = await runWearProgram(exactProg, personTwo, model, { other: { 'a/x.wear.ts': otherPiece } })
    expect(exactRes.problems).toEqual([])
    expect(sawColor).toBe('#00ff00')

    // Ambiguous basenames (`a/x.wear.ts` and `b/x.wear.ts`) with no exact `x.wear.ts` returns a clear problem.
    const ambigRes = await runWearProgram(
      validProg,
      {
        wear: [
          { kind: 'custom', from: 'a/x.wear.ts' },
          { kind: 'custom', from: 'b/x.wear.ts' },
        ],
      },
      model,
    )
    expect(ambigRes.figure).toBeUndefined()
    expect(ambigRes.problems[0]!.message).toMatch(/multiple custom garments/)
  },
  SLOW,
)

test(
  'M7 + M8: invisible custom sole (welt: 0) is rejected and edge: 0 soles produce zero degenerate triangles in both buildFigure and runWearProgram',
  async () => {
    expect(
      checkPieces([
        { type: 'sole', color: '#222222', side: 'left', height: 0.12, welt: 0, out: 0.005, edge: 0.003 },
      ])[0]!.message,
    ).toMatch(/0\.002 to 0\.15/)

    const edgeZeroSole: Piece = {
      type: 'sole',
      color: '#222222',
      side: 'left',
      height: 0.02,
      welt: 0.025,
      out: 0.003,
      edge: 0,
    }
    const directFig = buildFigure({ wear: [{ kind: 'custom', from: 'boot.wear.ts' }] }, model, {
      wear: { 'boot.wear.ts': [edgeZeroSole] },
    })
    expect(directFig.measures.soleHeight).toBeCloseTo(0.02, 5)
    const progRes = await runWearProgram({ name: 'boot', make: () => [edgeZeroSole] }, { wear: [] }, model)
    expect(progRes.problems).toEqual([])
    expect(progRes.figure!.measures.soleHeight).toBeCloseTo(0.02, 5)
  },
  SLOW,
)

test(
  'M9: custom garments honor falls on piece 2+, distinct materials per piece, and multiple disjoint torso regions in one cut',
  async () => {
    // 1. Piece 2+ `falls.share` takes effect even when piece 0 has no `falls`.
    const woman: Person = { body: { build: 'woman', chest: 1.18, underbust: 0.82, waist: 0.74 }, wear: [] }
    const noFallRes = await runWearProgram(
      {
        name: 'tunic',
        make: () => [
          { type: 'cut', color: '#333333', from: [{ limb: 'arm', side: 'left', along: [0.1, 0.3] }], out: 0.004 },
          { type: 'cut', color: '#445566', from: [{ limb: 'torso', level: [0.15, 0.65] }], out: 0.005 },
        ],
      },
      woman,
      model,
    )
    const withFallRes = await runWearProgram(
      {
        name: 'tunic',
        make: () => [
          { type: 'cut', color: '#333333', from: [{ limb: 'arm', side: 'left', along: [0.1, 0.3] }], out: 0.004 },
          {
            type: 'cut',
            color: '#445566',
            from: [{ limb: 'torso', level: [0.15, 0.65] }],
            out: 0.005,
            falls: { share: 1 },
          },
        ],
      },
      woman,
      model,
    )
    expect(noFallRes.problems).toEqual([])
    expect(withFallRes.problems).toEqual([])
    const underbustY = noFallRes.figure!.skeleton.joints.find((j) => j.name === 'spine_2')!.rest[1]
    const maxFrontZ = (part: Figure['parts'][number]) => {
      let most = -Infinity
      for (let i = 0; i < part.positions.length; i += 3) {
        const y = part.positions[i + 1]!
        // Measure at the underbust hollow below the bust, where `falls: { share: 1 }` hangs straight down.
        if (Math.abs(part.positions[i]!) < 0.06 && Math.abs(y - underbustY) < 0.03)
          most = Math.max(most, part.positions[i + 2]!)
      }
      return most
    }
    expect(maxFrontZ(withFallRes.part!)).toBeGreaterThan(maxFrontZ(noFallRes.part!) + 0.008)

    // 2. Mixed materials: cloth cut + leather solid produce separate parts preserving both materials.
    const mixedRes = await runWearProgram(
      {
        name: 'belted',
        make: () => [
          {
            type: 'cut',
            color: '#334455',
            material: 'cloth',
            from: [{ limb: 'torso', level: [0.2, 0.6] }],
            out: 0.005,
          },
          {
            type: 'solid',
            color: '#553311',
            material: 'leather',
            shape: { box: [0.04, 0.03, 0.01] },
            at: { limb: 'torso', along: 0.55, around: 0 },
            out: 0.005,
          },
        ],
      },
      { wear: [] },
      model,
    )
    expect(mixedRes.problems).toEqual([])
    expect(mixedRes.parts!.map((p) => p.material.kind)).toEqual(['cloth', 'leather'])

    // 3. Disjoint torso regions in a single cut produce vertices in BOTH bands.
    const disjointRes = await runWearProgram(
      {
        name: 'bands',
        make: () => [
          {
            type: 'cut',
            color: '#334455',
            from: [
              { limb: 'torso', level: [0.12, 0.22] },
              { limb: 'torso', level: [0.58, 0.68] },
            ],
            out: 0.005,
          },
        ],
      },
      { wear: [] },
      model,
    )
    expect(disjointRes.problems).toEqual([])
    const pos = disjointRes.part!.positions
    let minY = Infinity
    let maxY = -Infinity
    for (let i = 1; i < pos.length; i += 3) {
      minY = Math.min(minY, pos[i]!)
      maxY = Math.max(maxY, pos[i]!)
    }
    expect(maxY - minY).toBeGreaterThan(0.25)
  },
  SLOW,
)

test('L2 + L3: native Promise with throwing own `then` getter and hostile person/options getters never reject unhandled', async () => {
  const unhandled: unknown[] = []
  const onReject = (reason: unknown) => unhandled.push(reason)
  process.on('unhandledRejection', onReject)
  try {
    const p = Promise.reject(new Error('native boom'))
    Object.defineProperty(p, 'then', {
      get() {
        throw new Error('throwing then getter')
      },
    })
    const prog: WearProgram = { name: 'boom', make: () => p }
    expect(() =>
      buildFigure({ wear: [{ kind: 'custom', from: 'boom.wear.ts' }] }, model, { wear: { 'boom.wear.ts': prog } }),
    ).toThrow(/returned a Promise/)
    await new Promise((r) => setTimeout(r, 20))
    expect(unhandled).toEqual([])
  } finally {
    process.off('unhandledRejection', onReject)
  }

  // L3: hostile getters on person / options / program.name never reject runWearProgram or tryWearProgram.
  const hostilePerson = {
    get wear(): Person['wear'] {
      throw new Error('hostile wear getter')
    },
  } as unknown as Person
  const r1 = await runWearProgram({ name: 'ok', make: () => [] }, hostilePerson, model)
  expect(r1.figure).toBeUndefined()
  expect(r1.problems[0]!.message).toContain('hostile wear getter')

  const hostileOpts = {
    get values(): never {
      throw new Error('hostile values getter')
    },
  }
  const r2 = await runWearProgram({ name: 'ok', make: () => [] }, {}, model, hostileOpts)
  expect(r2.figure).toBeUndefined()
  expect(r2.problems[0]!.message).toContain('hostile values getter')

  const badTrial = await tryWearProgram(
    {
      get name(): string {
        throw new Error('hostile trial name')
      },
      make: () => [],
    } as unknown as WearProgram,
    model,
  )
  expect(badTrial.fine).toBe(false)
  expect(badTrial.runs[0]!.problems[0]!.message).toContain('hostile trial name')
})

test('L4: blocks.figure.ts draws coat and dress garments', async () => {
  const blocksProg = {
    name: 'blocks',
    make: (
      person: Parameters<typeof blocksFigure>[0],
      roll: (name: string) => number,
      values: Record<string, unknown>,
    ) => blocksFigure(person, figureDice(roll), { ...usualValues(blocksOptions), ...values } as never),
  }
  const coatRes = await runProgram(blocksProg, { wear: [{ kind: 'coat', length: 0.9, open: false }] })
  expect(coatRes.problems).toEqual([])
  expect(coatRes.figure!.parts.some((p) => p.name === 'coat')).toBe(true)

  const dressRes = await runProgram(blocksProg, {
    wear: [{ kind: 'dress', length: 0.7, flare: 0.6, belt: '#332211' }],
  })
  expect(dressRes.problems).toEqual([])
  expect(dressRes.figure!.parts.some((p) => p.name === 'dress')).toBe(true)
})

// ── Third cross-review regressions (items 1-15) ──────────────────────────────

test(
  'R1 + R8: pre-allocation vertex budget rejects huge hang rings early, and overlapping/duplicate regions emit zero duplicate triangles',
  async () => {
    // R8: repeating identical torso regions produces the exact same triangle count as one region (no duplicate coincident geometry).
    const single = await runWearProgram(
      {
        name: 'single',
        make: () => [{ type: 'cut', color: '#334455', from: [{ limb: 'torso', level: [0.1, 0.5] }], out: 0.005 }],
      },
      { wear: [] },
      model,
    )
    const doubled = await runWearProgram(
      {
        name: 'doubled',
        make: () => [
          {
            type: 'cut',
            color: '#334455',
            from: [
              { limb: 'torso', level: [0.1, 0.5] },
              { limb: 'torso', level: [0.1, 0.5] },
            ],
            out: 0.005,
          },
        ],
      },
      { wear: [] },
      model,
    )
    expect(single.problems).toEqual([])
    expect(doubled.problems).toEqual([])
    expect(doubled.part!.index.length).toBe(single.part!.index.length)

    // R1: multiple heavy pleated cuts with 48 rings + 48 pleats hit the vertex budget BEFORE allocating excess rings.
    const rings = Array.from({ length: 48 }, (_, i) => ({
      level: 0.62 + i * 0.02,
      out: 0.02,
      pleats: { count: 48, depth: 0.01 },
    }))
    const heavyCuts: Piece[] = Array.from({ length: 4 }, () => ({
      type: 'cut',
      color: '#334455',
      from: [{ limb: 'torso', level: [0.5, 0.6] }],
      out: 0.005,
      hang: rings,
    }))
    const t0 = performance.now()
    expect(() =>
      buildFigure({ wear: [{ kind: 'custom', from: 'huge-hang.wear.ts' }] }, model, {
        wear: { 'huge-hang.wear.ts': heavyCuts },
      }),
    ).toThrow(/40,000/)
    expect(performance.now() - t0).toBeLessThan(1000)
  },
  SLOW,
)

test('R2: checkPieces never invokes getters on unknown properties and short-circuits at MOST_PROBLEMS', () => {
  let unknownReads = 0
  const hostile: Record<string, unknown> = {
    type: 'cut',
    color: '#334455',
    from: [{ limb: 'torso', level: [0.1, 0.5] }],
    out: 0.005,
  }
  for (let k = 0; k < 500; k++) {
    Object.defineProperty(hostile, `extra_${k}`, {
      enumerable: true,
      get() {
        unknownReads++
        return 123
      },
    })
  }
  const problems = checkPieces([hostile])
  expect(problems.length).toBeLessThanOrEqual(20)
  expect(problems.length).toBeGreaterThan(0)
  expect(unknownReads).toBe(0)
})

test(
  'R3: an underlying jacket does not disable an outer closed coat tail drape in sit',
  () => {
    const fig = buildFigure({ wear: [{ kind: 'jacket' }, { kind: 'coat', length: 1, open: false }] }, model)
    const coat = fig.parts.find((p) => p.name === 'coat')!
    const sit = POSES.sit(fig)
    const hipZ = jointsOf(fig, sit)[JOINTS.indexOf('left_leg') * 3 + 2]!
    const at = posed(fig, coat, sit)
    let minRestY = Infinity
    for (let i = 1; i < coat.positions.length; i += 3) minRestY = Math.min(minRestY, coat.positions[i]!)
    let backMaxZ = -Infinity
    for (let v = 0; v < coat.positions.length / 3; v++) {
      if (coat.positions[v * 3 + 1]! < minRestY + 0.05 && coat.positions[v * 3 + 2]! < -0.1) {
        backMaxZ = Math.max(backMaxZ, at[v * 3 + 2]!)
      }
    }
    expect(backMaxZ).toBeLessThan(hipZ - 0.05)
  },
  SLOW,
)

test(
  'R4: blocks.figure.ts long coats stay above the floor across all 6 test bodies in stand, stride, sit and squat',
  async () => {
    const blocksProg = {
      name: 'blocks',
      make: (
        person: Parameters<typeof blocksFigure>[0],
        roll: (name: string) => number,
        values: Record<string, unknown>,
      ) => blocksFigure(person, figureDice(roll), { ...usualValues(blocksOptions), ...values } as never),
    }
    for (const tp of WEAR_TEST_PEOPLE) {
      const res = await runProgram(blocksProg, { ...tp.person, wear: [{ kind: 'coat', length: 1, open: false }] })
      expect(res.problems).toEqual([])
      for (const pose of ['stand', 'stride', 'sit', 'squat'] as const) {
        expect(lowestY(res.figure!, 'coat', pose), `blocks ${tp.who} ${pose}`).toBeGreaterThanOrEqual(0)
      }
    }
  },
  SLOW,
)

test('R5: closed puppet coats clear full-length flared puppet dresses cleanly', () => {
  const fig = buildFigure({
    look: 'puppet',
    wear: [
      { kind: 'dress', length: 1, flare: 1 },
      { kind: 'coat', length: 1, open: false },
    ],
  })
  const dress = fig.parts.find((p) => p.name === 'dress')!
  const coat = fig.parts.find((p) => p.name === 'coat')!
  const maxZ = (part: typeof dress, y0: number, y1: number) => {
    let most = -Infinity
    for (let i = 0; i < part.positions.length; i += 3) {
      if (part.positions[i + 1]! >= y0 && part.positions[i + 1]! <= y1) most = Math.max(most, part.positions[i + 2]!)
    }
    return most
  }
  for (const y of [0.2, 0.3, 0.5]) {
    expect(maxZ(coat, y - 0.03, y + 0.03)).toBeGreaterThan(maxZ(dress, y - 0.03, y + 0.03) + 0.005)
  }
})

test(
  'R6: trousers listed after a flared pleated dress layer underneath it without distortion or floor penetration',
  () => {
    const order = layersOf([{ kind: 'dress', length: 1, flare: 1, pleats: 1 }, { kind: 'trousers' }])
    expect(order.map(({ garment }) => garment.kind)).toEqual(['trousers', 'dress'])
    const fig = buildFigure({ wear: [{ kind: 'dress', length: 1, flare: 1, pleats: 1 }, { kind: 'trousers' }] }, model)
    const trousers = fig.parts.find((p) => p.name === 'trousers')!
    let maxX = 0
    for (let i = 0; i < trousers.positions.length; i += 3) maxX = Math.max(maxX, Math.abs(trousers.positions[i]!))
    expect(maxX).toBeLessThan(0.3)
    expect(lowestY(fig, 'trousers', 'stride')).toBeGreaterThanOrEqual(0)
  },
  SLOW,
)

test('R7: hang rings above the cut hem level or on a cut without a level bound are rejected by checkPieces', () => {
  const upward = checkPieces([
    {
      type: 'cut',
      color: '#334455',
      from: [{ limb: 'torso', level: [0.5, 0.75] }],
      out: 0.005,
      hang: [
        { level: 0.2, out: 0.02 },
        { level: 0.4, out: 0.03 },
      ],
    },
  ])
  expect(upward[0]!.message).toMatch(/strictly greater than the cut hem level/)

  const noLevel = checkPieces([
    {
      type: 'cut',
      color: '#334455',
      from: [{ limb: 'torso' }],
      out: 0.005,
      hang: [{ level: 1.0, out: 0.02 }],
    },
  ])
  expect(noLevel[0]!.message).toMatch(/lower level bound/)
})

test(
  'R9: tryWearProgram default run leaves body.given empty (matching runWearProgram)',
  async () => {
    let defaultGiven: string[] | undefined
    const prog: WearProgram = {
      name: 'probe',
      make: (body) => {
        if (defaultGiven === undefined) defaultGiven = [...body.given]
        return [{ type: 'cut', color: '#334455', from: [{ limb: 'torso', level: [0.1, 0.5] }], out: 0.005 }]
      },
    }
    const trial = await tryWearProgram(prog, model, {
      options: { size: { type: 'number', minimum: 0, maximum: 1, default: 0.5, description: 'Size.' } },
      people: [WEAR_TEST_PEOPLE[5]!],
      ends: false,
    })
    expect(trial.fine).toBe(true)
    expect(defaultGiven).toEqual([])
  },
  SLOW,
)

test('R10: native Promise with throwing configurable constructor getter never leaves an unhandled rejection', async () => {
  const unhandled: unknown[] = []
  const onReject = (reason: unknown) => unhandled.push(reason)
  process.on('unhandledRejection', onReject)
  try {
    const p1 = Promise.reject(new Error('ctor boom 1'))
    Object.defineProperty(p1, 'constructor', {
      configurable: true,
      get() {
        throw new Error('hostile constructor')
      },
    })
    expect(() =>
      buildFigure({ wear: [{ kind: 'custom', from: 'ctor.wear.ts' }] }, model, {
        wear: { 'ctor.wear.ts': { name: 'ctor', make: () => p1 } },
      }),
    ).toThrow(/returned a Promise/)

    const p2 = Promise.reject(new Error('ctor boom 2'))
    Object.defineProperty(p2, 'constructor', {
      configurable: true,
      get() {
        throw new Error('hostile constructor 2')
      },
    })
    const res = await runWearProgram({ name: 'ctor2', make: () => p2 }, {}, model)
    expect(res.figure).toBeUndefined()
    expect(res.problems.length).toBeGreaterThan(0)

    await new Promise((r) => setTimeout(r, 20))
    expect(unhandled).toEqual([])
  } finally {
    process.off('unhandledRejection', onReject)
  }
})

test('R11 + R12 + R14 + R15: internal Body helpers not exported, NECK_SPECS immutable, schema restricts pleats & values count, no circular import', async () => {
  // R11: internal Body-taking helpers are not on the public root barrel.
  const pub = await import('../src/index.js')
  expect('skirtRings' in pub).toBe(false)
  expect('dressPieces' in pub).toBe(false)
  expect('NECK_SPECS' in pub).toBe(false)

  // R12: mutating returned piecesOf({ kind: 'dress' })[0].neck does not pollute subsequent calls.
  const { facts } = growBody({}, model)
  const first = piecesOf({ kind: 'dress', neck: 'square' }, facts)[0] as {
    neck?: { wide?: number; square?: { wide: number } }
  }
  const origWide = first.neck!.wide
  const origSqWide = first.neck!.square!.wide
  first.neck!.wide = 999
  first.neck!.square!.wide = 888
  const second = piecesOf({ kind: 'dress', neck: 'square' }, facts)[0] as {
    neck?: { wide?: number; square?: { wide: number } }
  }
  expect(second.neck!.wide).toBe(origWide)
  expect(second.neck!.square!.wide).toBe(origSqWide)

  // R14: PERSON_SCHEMA separates trousers (no pleats) from skirt (with pleats) and caps custom values at 40 properties.
  const anyOf = (PERSON_SCHEMA.properties as Record<string, { items: { anyOf: Record<string, unknown>[] } }>).wear!
    .items.anyOf
  const kindEnum = (s: Record<string, unknown>) =>
    (s.properties as Record<string, { enum?: string[] }>).kind?.enum ?? []
  const trouserSchema = anyOf.find((s) => kindEnum(s).includes('trousers'))!
  const skirtSchema = anyOf.find((s) => kindEnum(s).includes('skirt'))!
  const customSchema = anyOf.find((s) => kindEnum(s).includes('custom'))!
  expect('pleats' in (trouserSchema.properties as Record<string, unknown>)).toBe(false)
  expect('pleats' in (skirtSchema.properties as Record<string, unknown>)).toBe(true)
  expect((customSchema.properties as Record<string, { maxProperties?: number }>).values!.maxProperties).toBe(40)

  // R15: direct import of src/wear/wear.ts succeeds cleanly in a fresh process (no circular import TDZ).
  const imp = Bun.spawnSync(['bun', '-e', 'await import("./src/wear/wear.ts")'], {
    cwd: resolve(import.meta.dir, '..'),
    stderr: 'pipe',
  })
  expect(imp.exitCode).toBe(0)
})

test('R13: scripts/try-wear.ts rejects out-of-range --set overrides with exit code 2', () => {
  const res = Bun.spawnSync(
    ['bun', 'scripts/try-wear.ts', 'examples/wear/cape.wear.ts', '--set', 'length: 99', '--quick'],
    { cwd: resolve(import.meta.dir, '..'), stderr: 'pipe', stdout: 'pipe' },
  )
  expect(res.exitCode).toBe(2)
  expect(res.stderr.toString()).toContain('from 0.25 to 0.88')
})

test('Solid disc requires out >= 0.001, Solid box honors out, and Cut ease honors height and around', async () => {
  // Disc with out: 0 is rejected up front by checkPieces (no collapsed side triangles later).
  const discErrs = checkPieces([
    { type: 'solid', color: '#c9a13a', shape: { disc: 0.015 }, at: { limb: 'torso', along: 0.2, around: 0 }, out: 0 },
  ])
  expect(discErrs).toHaveLength(1)
  expect(discErrs[0]!.message).toMatch(/0\.001 to 0\.08.*disc/)

  // Box honors out when larger than underlying cloth offset.
  const boxOf = (out: number): Piece[] => [
    {
      type: 'solid',
      color: '#c9a13a',
      shape: { box: [0.05, 0.05, 0.02] },
      at: { limb: 'torso', along: 0.2, around: 0 },
      out,
    },
  ]
  const b0 = await runWearProgram({ name: 'b0', make: () => boxOf(0) }, { wear: [] }, model)
  const b5 = await runWearProgram({ name: 'b5', make: () => boxOf(0.05) }, { wear: [] }, model)
  expect(b0.problems).toEqual([])
  expect(b5.problems).toEqual([])
  expect(b0.part!.positions.every((v, i) => v === b5.part!.positions[i])).toBe(false)

  // Cut.ease honors height and around bounds.
  const cutOf = (ease: NonNullable<Extract<Piece, { type: 'cut' }>['ease']>): Piece[] => [
    { type: 'cut', color: '#3b4a5e', from: [{ limb: 'torso', level: [0.2, 0.8] }], out: 0.005, ease },
  ]
  const eNone = await runWearProgram({ name: 'eNone', make: () => cutOf([]) }, { wear: [] }, model)
  const eHeight = await runWearProgram(
    { name: 'eHeight', make: () => cutOf([{ in: { limb: 'torso', height: [1.0, 1.4] }, out: 0.05 }]) },
    { wear: [] },
    model,
  )
  const eAround = await runWearProgram(
    {
      name: 'eAround',
      make: () => cutOf([{ in: { limb: 'torso', level: [0.2, 0.8], around: [0.4, 0.6] }, out: 0.05 }]),
    },
    { wear: [] },
    model,
  )
  const eFull = await runWearProgram(
    { name: 'eFull', make: () => cutOf([{ in: { limb: 'torso', level: [0.2, 0.8] }, out: 0.05 }]) },
    { wear: [] },
    model,
  )
  expect(eNone.part!.positions.every((v, i) => v === eHeight.part!.positions[i])).toBe(false)
  expect(eAround.part!.positions.every((v, i) => v === eFull.part!.positions[i])).toBe(false)
  expect(eAround.part!.positions.every((v, i) => v === eNone.part!.positions[i])).toBe(false)

  // Without a stretch all of the limb gets it, as with `around` alone.
  const eWhole = await runWearProgram(
    { name: 'eWhole', make: () => cutOf([{ in: { limb: 'torso' }, out: 0.05 }]) },
    { wear: [] },
    model,
  )
  expect(eWhole.part!.positions.every((v, i) => v === eNone.part!.positions[i])).toBe(false)

  // Room along two stretches at once is no one thing: it is refused instead of one of them being lost.
  for (const both of [
    { level: [0.2, 0.8], height: [2, 3] },
    { along: [0, 1], level: [0.2, 0.8] },
  ] as const) {
    const errs = checkPieces(cutOf([{ in: { limb: 'torso', ...both } as unknown as Region, out: 0.05 }]))
    expect(errs).toHaveLength(1)
    expect(errs[0]!.message).toMatch(/ease\[0\]\.in has (level and height|along and level).*keep one/)
  }
}, 20_000)
