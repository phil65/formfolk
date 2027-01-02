/**
 * Tries a `.wear.ts` garment program out on diverse bodies at its usual options and with every option at its ends,
 * checking pieces, geometry and poses (`tryWearProgram`; docs/wear.md is the guide for its writer):
 *
 *   bun scripts/try-wear.ts examples/wear/cape.wear.ts
 *   bun scripts/try-wear.ts examples/wear/cape.wear.ts --pictures sheets
 *   bun scripts/try-wear.ts examples/wear/pleated-dress.wear.ts --set 'neck: boat' --quick
 *
 *   --set      options that are set, as YAML; then those are the usual ones
 *   --quick    only the usual options, not their ends
 *   --shading  smooth, flat or toon for the sheets, as scripts/shot.ts has it
 * The file is run with a plain `import`, not in a sandbox: only programs you know.
 */
import { mkdirSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { parse } from 'yaml'
import {
  nameOfWearProgram,
  readModel,
  tryWearProgram,
  usualValues,
  wearDice,
  type WearFunction,
  type WearOptions,
} from '../src/index.js'

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    pictures: { type: 'string' },
    set: { type: 'string' },
    quick: { type: 'boolean', default: false },
    shading: { type: 'string', default: 'smooth' },
  },
})
const [file] = positionals
if (!file) {
  console.error('bun scripts/try-wear.ts <name>.wear.ts [--pictures folder] [--set "length: 0.8"] [--quick]')
  process.exit(2)
}

const full = resolve(file)
const program = (await import(full)) as { default: WearFunction; options?: WearOptions }
const name = nameOfWearProgram(full)
const set = parse(`{${(values.set ?? '').replace(/^\{|\}$/g, '')}}`) as Record<string, unknown>
const declared = program.options ?? {}
const unknown = Object.keys(set).filter((key) => !Object.hasOwn(declared, key))
if (unknown.length) {
  console.error(`${name} has no option ${unknown.join(', ')}; there are ${Object.keys(declared).join(', ') || 'none'}`)
  process.exit(2)
}
const COLOR_RE = /^#[0-9a-fA-F]{6}$/
for (const [key, val] of Object.entries(set)) {
  const spec = declared[key]!
  if (spec.type === 'boolean') {
    if (typeof val !== 'boolean') {
      console.error(`${name}: --set ${key} must be true or false, got ${JSON.stringify(val)}`)
      process.exit(2)
    }
  } else if (spec.type === 'number' || spec.type === 'integer') {
    const ok = typeof val === 'number' && Number.isFinite(val) && (spec.type !== 'integer' || Number.isInteger(val))
    if (!ok || val < spec.minimum || val > spec.maximum) {
      console.error(
        `${name}: --set ${key} must be ${spec.type === 'integer' ? 'an integer' : 'a number'} from ${spec.minimum} to ${spec.maximum}, got ${JSON.stringify(val)}`,
      )
      process.exit(2)
    }
  } else if (spec.type === 'string') {
    if (typeof val !== 'string') {
      console.error(`${name}: --set ${key} must be a string, got ${JSON.stringify(val)}`)
      process.exit(2)
    }
    if ('enum' in spec && !spec.enum.includes(val)) {
      console.error(`${name}: --set ${key} must be one of ${spec.enum.join(', ')}, got ${JSON.stringify(val)}`)
      process.exit(2)
    }
    if ('format' in spec && spec.format === 'color' && !COLOR_RE.test(val)) {
      console.error(`${name}: --set ${key} must be a #rrggbb color, got ${JSON.stringify(val)}`)
      process.exit(2)
    }
    if ('anyOf' in spec) {
      const [words, fmt] = spec.anyOf
      if (!words.enum.includes(val) && !(fmt.format === 'color' && COLOR_RE.test(val))) {
        console.error(
          `${name}: --set ${key} must be ${words.enum.join(', ')} or a #rrggbb color, got ${JSON.stringify(val)}`,
        )
        process.exit(2)
      }
    }
  }
}
const options = Object.fromEntries(
  Object.entries(declared).map(([key, option]) => [
    key,
    Object.hasOwn(set, key) ? { ...option, default: set[key] } : option,
  ]),
) as WearOptions

const root = resolve(import.meta.dir, '..')
const model = await readModel(new Uint8Array(await Bun.file(join(root, 'data/body.bin')).arrayBuffer()))

const trial = await tryWearProgram(
  {
    name,
    make: (body, roll, given) => program.default(body, wearDice(roll), { ...usualValues(options), ...given } as never),
  },
  model,
  { options, ends: !values.quick },
)
console.log(trial.text)

if (values.pictures !== undefined && trial.fine) {
  mkdirSync(values.pictures, { recursive: true })
  const shot = join(import.meta.dir, 'shot.ts')
  const usual = usualValues(options)
  const custom = { kind: 'custom', from: basename(full), ...(Object.keys(usual).length ? { values: usual } : {}) }
  const people = [
    JSON.stringify({
      name: 'Woman',
      body: { build: 'woman', height: 1.68 },
      wear: [{ kind: 'shirt' }, { kind: 'trousers' }, custom, { kind: 'shoes' }],
    }),
    JSON.stringify({
      name: 'Man',
      body: { build: 'man', height: 1.85 },
      wear: [{ kind: 'shirt' }, { kind: 'trousers' }, custom, { kind: 'boots' }],
    }),
    JSON.stringify({
      name: 'Heavy',
      body: { build: 'woman', height: 1.64, chest: 1.24, waist: 1.12, hip: 1.28 },
      wear: [custom, { kind: 'shoes' }],
    }),
  ]
  const bodiesOut = resolve(values.pictures, `${name}-bodies.png`)
  const posesOut = resolve(values.pictures, `${name}-poses.png`)
  let shotFailed = false
  for (const [label, args, out] of [
    [
      'bodies',
      [
        ...people,
        '--view',
        'front,three-quarter,side,back',
        '--width',
        '280',
        '--height',
        '460',
        '--across',
        '--label',
      ],
      bodiesOut,
    ],
    [
      'poses',
      [
        people[0]!,
        '--pose',
        'stand',
        '--pose',
        'stride',
        '--pose',
        'sit',
        '--pose',
        'squat',
        '--view',
        'three-quarter,side',
        '--width',
        '280',
        '--height',
        '460',
        '--across',
        '--label',
      ],
      posesOut,
    ],
  ] as const) {
    const run = Bun.spawn(['bun', shot, ...args, '--wear', full, '--shading', values.shading, '--out', out], {
      stdout: 'ignore',
      stderr: 'pipe',
    })
    const code = await run.exited
    const wrong = code === 0 ? '' : await new Response(run.stderr).text()
    if (code !== 0) shotFailed = true
    console.log(wrong ? `no picture ${label}: ${wrong.trim().split('\n').slice(-3).join(' | ')}` : out)
  }
  if (shotFailed) process.exit(1)
}

process.exit(trial.fine ? 0 : 1)
