/**
 * Tries a figure program out: it draws the test people at the usual options and with every option at its ends, lets each
 * act, and says what is wrong and what to write instead (`tryProgram`; docs/figures.md is the guide for its writer):
 *
 *   bun scripts/try.ts examples/figures/blocks.figure.ts
 *   bun scripts/try.ts blocks.figure.ts --pictures sheets     five sheets into that folder: blocks-people.png, -faces,
 *                                                            -moods, -walk and -act
 *   bun scripts/try.ts blocks.figure.ts --set 'edge: 0' --quick
 *
 *   --set    options that are set, as YAML; then those are the usual ones
 *   --quick  only the usual options, not their ends
 *   --shading  smooth, flat or toon for the sheets, as scripts/shot.ts has it
 * The file is run with a plain `import`, not in a sandbox: only programs you know.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { parse } from 'yaml'
import {
  figureDice,
  type FigureFunction,
  type FigureOptions,
  nameOfProgram,
  tryProgram,
  usualValues,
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
  console.error('bun scripts/try.ts <name>.figure.ts [--pictures folder] [--set "edge: 0"] [--quick]')
  process.exit(2)
}

const program = (await import(resolve(file))) as { default: FigureFunction; options?: FigureOptions }
const name = nameOfProgram(file)
const set = parse(`{${(values.set ?? '').replace(/^\{|\}$/g, '')}}`) as Record<string, never>
const options = Object.fromEntries(
  Object.entries(program.options ?? {}).map(([key, option]) => [
    key,
    Object.hasOwn(set, key) ? { ...option, default: set[key] } : option,
  ]),
) as FigureOptions
const unknown = Object.keys(set).filter((key) => !Object.hasOwn(options, key))
if (unknown.length) {
  console.error(`${name} has no option ${unknown.join(', ')}; there are ${Object.keys(options).join(', ') || 'none'}`)
  process.exit(2)
}

const trial = await tryProgram(
  {
    name,
    make: (person, roll, given) =>
      program.default(person, figureDice(roll), { ...usualValues(options), ...given } as never),
  },
  { options, ends: !values.quick },
)
console.log(trial.text)

/** One sheet through scripts/shot.ts, of the people called so. */
async function sheet(out: string, folder: string, drafts: string, people: readonly string[], args: readonly string[]) {
  const files = people.map((who) => join(drafts, `${who}.draft.json`))
  const to = resolve(folder, `${name}-${out}.png`)
  const shot = join(import.meta.dir, 'shot.ts')
  const run = Bun.spawn(
    ['bun', shot, ...files, '--across', '--label', '--shading', values.shading, ...args, '--out', to],
    {
      stdout: 'ignore',
      stderr: 'pipe',
    },
  )
  const wrong = (await run.exited) === 0 ? '' : await new Response(run.stderr).text()
  console.log(wrong ? `no picture ${out}: ${wrong.trim().split('\n').slice(-3).join(' | ')}` : to)
}

const drawn = trial.runs.filter(({ draft, set: at }) => draft && !at)
if (values.pictures !== undefined && drawn.length) {
  mkdirSync(values.pictures, { recursive: true })
  const drafts = mkdtempSync(join(tmpdir(), 'figure-'))
  for (const { who, draft } of drawn)
    writeFileSync(join(drafts, `${who}.draft.json`), JSON.stringify({ person: { name: who }, draft }))
  const there = (names: readonly string[]) => names.filter((who) => drawn.some((one) => one.who === who))
  const size = (width: number, height: number) => ['--width', `${width}`, '--height', `${height}`]
  const each = (flag: string, list: readonly string[]) => list.flatMap((one) => [flag, one])
  const make = (out: string, people: readonly string[], args: readonly string[]) =>
    sheet(out, values.pictures!, drafts, people, args)
  try {
    const all = drawn.map(({ who }) => who)
    await make('people', all, ['--wrap', '8', '--view', 'front,three-quarter,side,back', ...size(200, 330)])
    const faces = there(['Anna', 'Bruno', 'Carla', 'Walter', 'Mei', 'Bare', 'Coat', 'Curls'])
    await make('faces', faces, ['--view', 'face,face-three-quarter', ...size(240, 240)])
    const moods = ['calm', 'smile', 'laugh', 'angry', 'sad', 'surprised', 'asleep']
    await make('moods', there(['Anna', 'Bruno', 'Coat']), [
      ...each('--mood', moods),
      '--wrap',
      '7',
      '--view',
      'face',
      ...size(220, 220),
    ])
    const walk = ['--order', 'go: {to: [0, 0, 3]}', '--at', '0.3,0.6,0.9,1.2,1.5']
    await make('walk', there(['Anna', 'Skirt', 'Coat']), [...walk, '--view', 'side', ...size(240, 360)])
    // Whoever wears a skirt, an open coat and long hair: what hangs is what breaks on a seat.
    const act = each('--order', [
      'sit: {at: 0.5, height: 0.45}',
      'say: {at: 2.5, text: "Oh, hello there"}',
      'gesture: {at: 4, name: wave}',
    ])
    await make('act', there(['Anna', 'Skirt', 'Coat']), [
      ...act,
      '--at',
      '0,1.6,2.8,4.6',
      '--seat',
      '0.45',
      '--view',
      'three-quarter,side',
      ...size(250, 360),
    ])
  } finally {
    rmSync(drafts, { recursive: true })
  }
}
process.exit(trial.fine ? 0 : 1)
