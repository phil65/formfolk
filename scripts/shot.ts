/**
 * Pictures of people without a screen, for whoever builds or checks a figure:
 *
 *   bun scripts/shot.ts anna.person.yaml --out anna.png
 *   bun scripts/shot.ts anna.yaml '{body: {build: man}}' --view front,side,face --pose sit --out sheet.png
 *
 * Each person (a YAML or JSON file, or the text itself in braces) is a row, each view a column. A file `name.draft.json`
 * is a figure as data (docs/internals.md, "A look as data"): a `Draft`, or `{ person, draft }`. `--pose`, `--mood`,
 * `--shape` and `--shading` may be there several times: then every person has a row for each.
 *   --view   front, side, back, three-quarter, above, face, face-side, face-three-quarter, face-back, face-above,
 *            bust, hand, hand-front, hand-side, hand-back, hand-above, feet; several with commas. Default front.
 *   --pose   a, stand, arms-up, squat, sit, stride, twist. Default stand.
 *   --hand   both hands in a shape: open, wide, relaxed, fist, grip, point, peace, thumb-up; several times for a row each
 *   --mood   calm, smile, laugh, angry, sad, surprised, asleep, disgusted
 *   --shape  face shapes by their name: jaw_drop=0.6,lip_corner_puller_l=1
 *   --shading smooth (default), flat: every triangle shows, as on low-poly models, or toon: flat colours, one hard step
 *            from light to shade, an ink line around every part
 *   --body   fine (default) or coarse: grown from data/body-coarse.bin, with fewer vertices
 *   --look   natural or puppet: draws everybody so, whatever `look` their text has. What of a person does not show on
 *            a puppet is printed.
 *   --order  what they are told from second 0 on, as YAML: 'go: {to: [0, 0, 3]}'; several times for several orders
 *            (docs/internals.md, "Acting"). With `--at 0,0.25,0.5` each person has a row for each of these seconds:
 *            a walk as stills. Then `--pose` is not used.
 *   --check  with `--order`: prints what is wrong in how they move, from second 0 to one after the last order
 *   --seat   a plain block that high in metres where `sit` puts them: `--order 'sit: {at: 0, height: 0.45}' --seat 0.45`
 *   --thing  a thing they are told to take, as boxes around its zero point, size and middle in metres:
 *            `--order 'take: {thing: cup, from: [-0.2, 0.75, 0.4]}' --thing 'cup: {size: [0.07, 0.1, 0.07], at: [0, 0.05, 0]}'`,
 *            or a list of boxes; several times for several things
 *   --block  a plain box in the room, a table say: '{size: [0.8, 0.75, 0.4], at: [0, 0.375, 0.55]}'; several times
 *   --width, --height   of one picture in pixels (400 × 640; face views look best square)
 *   --grid   so many squares across each picture, numbered and the same in every one: `--grid 8`. What a thigh or an
 *            arm fills in one picture can be counted against another.
 *   --under  a picture to compare a pose with (a drawing, a photo, an earlier shot): it lies over every view at half
 *            strength, whole and in the middle. The view `picture` shows it alone: `--view picture,side --under
 *            drawing.png --grid 8`. `--mix 0.3` changes the strength, `--mix 0` keeps it to its own view.
 *   --label  write each person's name or text under its row
 *   --across people side by side, their views below each other; --wrap 8 begins a new row after so many
 * Figures drawn by a program, `blocks.figure.ts`: scripts/try.ts tries one out and makes its sheets with this script.
 * The browser is Chromium's headless shell, as playwright installs it (`bunx playwright install chromium`).
 */
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, isAbsolute, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'
import { parse } from 'yaml'
import { type MoodName, MOODS } from '../src/figure/moods.js'
import { HAND_SHAPE_NAMES, type HandShape } from '../src/act/index.js'
import { checkDraft } from '../src/draft/index.js'
import { growBody, needsModel } from '../src/figure/build.js'
import { readModel } from '../src/model/index.js'
import { checkPerson, LOOKS, wearProgramsOf } from '../src/person/index.js'
import { usualValues } from '../src/program/index.js'
import {
  heardBodyOf,
  type Piece,
  readPieces,
  wearDice,
  type WearFunction,
  type WearOptions,
  wearRollOf,
} from '../src/wear/index.js'
import type { Job, Shading, Take } from './shot-page.ts'

const root = resolve(import.meta.dir, '..')
const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    view: { type: 'string', default: 'front' },
    pose: { type: 'string', multiple: true, default: ['stand'] },
    hand: { type: 'string', multiple: true, default: [] },
    mood: { type: 'string', multiple: true, default: [] },
    shape: { type: 'string', multiple: true, default: [''] },
    shading: { type: 'string', multiple: true, default: ['smooth'] },
    body: { type: 'string', default: 'fine' },
    look: { type: 'string' },
    wear: { type: 'string', multiple: true, default: [] },
    order: { type: 'string', multiple: true, default: [] },
    at: { type: 'string', default: '0' },
    seat: { type: 'string' },
    grid: { type: 'string' },
    under: { type: 'string' },
    mix: { type: 'string', default: '0.5' },
    check: { type: 'boolean', default: false },
    thing: { type: 'string', multiple: true, default: [] },
    block: { type: 'string', multiple: true, default: [] },
    width: { type: 'string', default: '400' },
    height: { type: 'string', default: '640' },
    background: { type: 'string', default: '#e8e6e1' },
    label: { type: 'boolean', default: false },
    across: { type: 'boolean', default: false },
    wrap: { type: 'string' },
  },
})
if (!values.out || !positionals.length) {
  console.error(
    'bun scripts/shot.ts <person.yaml | "{…}"> … --out picture.png   (the head of scripts/shot.ts has the rest)',
  )
  process.exit(2)
}

if (values.look !== undefined && !LOOKS.includes(values.look as never)) {
  console.error(`--look is ${LOOKS.join(' or ')}, not "${values.look}"`)
  process.exit(2)
}
/** A person's text, or a figure as data: `name.draft.json` holds a `Draft`, or `{ person, draft }`. */
const given = positionals.map((one) => {
  if (one.trim().startsWith('{')) return { person: parse(one) ?? {} }
  const read = parse(readFileSync(one, 'utf8')) ?? {}
  if (!one.endsWith('.draft.json')) return { person: read }
  const draft = read.draft ?? read
  return { person: read.person ?? { name: draft.id }, draft }
})
const texts = given.map(({ person }) => person)
const drafts = given.map(({ draft }) => draft)
// A text with errors would be drawn as somebody else (a field that is not read is the usual one): say so instead.
texts.forEach((person, at) => {
  const errors = checkPerson(person).filter(({ severity }) => severity === 'error')
  if (!errors.length) return
  console.error(`${positionals[at]}:\n${errors.map(({ message }) => `- ${message}`).join('\n')}`)
  process.exit(2)
})
drafts.forEach((draft, at) => {
  const errors = draft ? checkDraft(draft).filter(({ severity }) => severity === 'error') : []
  if (!errors.length) return
  console.error(`${positionals[at]}:\n${errors.map(({ message }) => `- ${message}`).join('\n')}`)
  process.exit(2)
})
const people = texts.map((person, at) => (values.look && !drafts[at] ? { ...person, look: values.look } : person))
people.forEach((person, at) => {
  const notes = person.look === 'puppet' ? checkPerson(person) : []
  if (notes.length) console.log(`${positionals[at]}:\n${notes.map(({ message }) => `- ${message}`).join('\n')}`)
})
const shapesOf = (text: string): Record<string, number> =>
  Object.fromEntries(
    text
      .split(',')
      .filter(Boolean)
      .map((pair) => {
        const [name, amount = '1'] = pair.split('=')
        return [name!.trim(), Number(amount)]
      }),
  )
/** The faces to take: every mood, and every list of shapes. */
const faces = [
  ...values.mood.map((mood) => {
    if (!(mood in MOODS)) throw new Error(`There is no mood "${mood}". There are: ${Object.keys(MOODS).join(', ')}`)
    return { said: mood, shapes: MOODS[mood as MoodName] as Record<string, number> }
  }),
  ...values.shape
    .filter((shape) => shape || !values.mood.length)
    .map((shape) => ({ said: shape || 'at rest', shapes: shapesOf(shape) })),
]
if (values.grid !== undefined && !(Number(values.grid) >= 1 && Number(values.grid) <= 64)) {
  console.error(`--grid is how many squares go across a picture, from 1 to 64, not "${values.grid}"`)
  process.exit(2)
}
if (values.under !== undefined && !existsSync(values.under)) {
  console.error(`--under is a picture file to compare with; there is no "${values.under}"`)
  process.exit(2)
}
if (!(Number(values.mix) >= 0 && Number(values.mix) <= 1)) {
  console.error(`--mix is how much of the picture shows over a view, from 0 to 1, not "${values.mix}"`)
  process.exit(2)
}
const several = (list: unknown[]) => list.length > 1
const orders = values.order.map((text) => parse(text.trim().startsWith('{') ? text : `{${text}}`))
const things = Object.assign({}, ...values.thing.map((text) => parse(text.trim().startsWith('{') ? text : `{${text}}`)))
const seconds = values.at.split(',').map(Number)
for (const hand of values.hand) {
  if (!HAND_SHAPE_NAMES.includes(hand as HandShape)) {
    console.error(`There is no shape of a hand "${hand}". There are: ${HAND_SHAPE_NAMES.join(', ')}`)
    process.exit(2)
  }
}
const hands = values.hand.length ? (values.hand as HandShape[]) : [undefined]
const shadings = values.shading as Shading[]
for (const shading of shadings) {
  if (!['smooth', 'flat', 'toon'].includes(shading)) {
    console.error(`--shading is smooth, flat or toon, not "${shading}"`)
    process.exit(2)
  }
}
const body = { fine: 'data/body.bin', coarse: 'data/body-coarse.bin' }[values.body]
if (!body) {
  console.error(`--body is fine or coarse, not "${values.body}"`)
  process.exit(2)
}
// Resolve `.wear.ts` garment programs safely: skip puppets/figure programs, and only import paths explicitly
// allowlisted via `--wear <file>` or canonical real paths strictly inside `examples/wear/` (no symlink escape).
const examplesWearReal = realpathSync(resolve(root, 'examples', 'wear'))
const allowedWear = new Map<string, string>()
for (const given of values.wear) {
  const full = resolve(given)
  if (!existsSync(full)) {
    console.error(`--wear file not found: "${given}"`)
    process.exit(2)
  }
  const real = realpathSync(full)
  allowedWear.set(given, real)
  allowedWear.set(full, real)
  allowedWear.set(real, real)
  allowedWear.set(basename(full), real)
}
function canonicalInside(parentReal: string, candidate: string): string | undefined {
  if (!existsSync(candidate)) return undefined
  const real = realpathSync(candidate)
  const rel = relative(parentReal, real)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel) ? real : undefined
}
function resolveWearPath(from: string): string {
  const explicit = allowedWear.get(from) ?? allowedWear.get(basename(from))
  if (explicit) return explicit
  if (!isAbsolute(from) && !from.split(/[\\/]/).includes('..')) {
    const direct = canonicalInside(examplesWearReal, resolve(root, from))
    if (direct) return direct
    const nested = canonicalInside(examplesWearReal, resolve(examplesWearReal, from))
    if (nested) return nested
  }
  console.error(
    `Refusing to import custom garment program "${from}" from a person file: only safe relative paths inside examples/wear/ run automatically. Pass --wear <path> to allow it explicitly.`,
  )
  process.exit(2)
}

const COLOR_RE = /^#[0-9a-fA-F]{6}$/
function validateWearValues(
  from: string,
  given: Record<string, unknown> | undefined,
  declared: WearOptions | undefined,
): void {
  if (!given || !declared) return
  for (const [key, val] of Object.entries(given)) {
    const spec = declared[key]
    if (!spec) {
      const allowed = Object.keys(declared)
      console.error(
        `${from}: unknown option "${key}"${allowed.length ? ` (allowed: ${allowed.join(', ')})` : ' (program takes no options)'}`,
      )
      process.exit(2)
    }
    if (spec.type === 'boolean') {
      if (typeof val !== 'boolean') {
        console.error(`${from}: option "${key}" must be true or false, got ${JSON.stringify(val)}`)
        process.exit(2)
      }
      continue
    }
    if (spec.type === 'number' || spec.type === 'integer') {
      const isNum =
        typeof val === 'number' && Number.isFinite(val) && (spec.type !== 'integer' || Number.isInteger(val))
      if (!isNum || val < spec.minimum || val > spec.maximum) {
        console.error(
          `${from}: option "${key}" must be ${spec.type === 'integer' ? 'an integer' : 'a number'} from ${spec.minimum} to ${spec.maximum}, got ${JSON.stringify(val)}`,
        )
        process.exit(2)
      }
      continue
    }
    if (spec.type === 'string') {
      if (typeof val !== 'string') {
        console.error(`${from}: option "${key}" must be a string, got ${JSON.stringify(val)}`)
        process.exit(2)
      }
      if ('enum' in spec && !spec.enum.includes(val)) {
        console.error(`${from}: option "${key}" must be one of ${spec.enum.join(', ')}, got ${JSON.stringify(val)}`)
        process.exit(2)
      }
      if ('format' in spec && spec.format === 'color' && !COLOR_RE.test(val)) {
        console.error(`${from}: option "${key}" must be a #rrggbb color, got ${JSON.stringify(val)}`)
        process.exit(2)
      }
      if ('anyOf' in spec) {
        const [words, fmt] = spec.anyOf
        if (!words.enum.includes(val) && !(fmt.format === 'color' && COLOR_RE.test(val))) {
          console.error(
            `${from}: option "${key}" must be ${words.enum.join(', ')} or a #rrggbb color, got ${JSON.stringify(val)}`,
          )
          process.exit(2)
        }
      }
    }
  }
}

const customWears: (Record<string, Piece[]> | undefined)[] = people.map(() => undefined)
if (people.some((person, i) => !drafts[i] && needsModel(person) && wearProgramsOf(person).length > 0)) {
  const hostModel = await readModel(new Uint8Array(await Bun.file(join(root, body)).arrayBuffer()))
  for (let i = 0; i < people.length; i++) {
    const person = people[i]!
    const refs = drafts[i] || !needsModel(person) ? [] : wearProgramsOf(person)
    if (!refs.length) continue
    const { facts } = growBody(person, hostModel)
    const resolved: Record<string, Piece[]> = {}
    for (const ref of refs) {
      const target = resolveWearPath(ref.from)
      const mod = (await import(target)) as { default: WearFunction; options?: WearOptions }
      validateWearValues(ref.from, ref.values, mod.options)
      const entry = person.wear?.[ref.index]
      const heard = heardBodyOf(facts, person, entry?.kind === 'custom' ? entry : undefined)
      const raw = mod.default(heard, wearDice(wearRollOf(person, ref.name)), {
        ...usualValues(mod.options),
        ...ref.values,
      } as never)
      const { pieces, problems: bad } = readPieces(raw)
      if (bad.length || !pieces) {
        console.error(`${ref.from}:\n${bad.map(({ message }) => `- ${message}`).join('\n')}`)
        process.exit(2)
      }
      resolved[ref.from] = pieces
    }
    customWears[i] = resolved
  }
}
const still: Take[] = people.flatMap((person, i) =>
  values.pose.flatMap((pose) =>
    hands.flatMap((hand) =>
      faces.flatMap((face) =>
        shadings.map((shading) => {
          const given = positionals[i]!.trim()
          const many = several(values.pose) || several(hands) || several(faces) || several(shadings)
          const said = [
            ...(people.length > 1 || !many
              ? [person.name ?? (given.startsWith('{') ? given : given.split('/').pop())]
              : []),
            ...(several(values.pose) ? [pose] : []),
            ...(several(hands) ? [hand] : []),
            ...(several(faces) ? [face.said] : []),
            ...(several(shadings) ? [shading] : []),
          ]
          return {
            ...{ person, pose, shapes: face.shapes, shading, label: said.join(' · ') },
            ...(hand && { hand }),
            ...(drafts[i] && { draft: drafts[i] }),
            ...(customWears[i] && { customWear: customWears[i] }),
          }
        }),
      ),
    ),
  ),
)
/** With orders: every person at every second asked for. */
const moving: Take[] = people.flatMap((person, i) =>
  seconds.map((at) => {
    const given = positionals[i]!.trim()
    const who = people.length > 1 ? `${person.name ?? (given.startsWith('{') ? given : given.split('/').pop())} · ` : ''
    const face = faces[0]!
    return {
      person,
      pose: 'stand',
      shapes: face.shapes,
      shading: shadings[0]!,
      label: `${who}${at} s`,
      orders,
      at,
      ...(drafts[i] && { draft: drafts[i] }),
      ...(customWears[i] && { customWear: customWears[i] }),
    }
  }),
)
const takes = orders.length ? moving : still
const job: Job = {
  takes,
  views: values.view.split(',').map((view) => view.trim()),
  width: Number(values.width),
  height: Number(values.height),
  background: values.background,
  labels: values.label,
  check: values.check,
  ...(values.seat !== undefined && { seat: Number(values.seat) }),
  ...(values.grid !== undefined && { grid: Number(values.grid) }),
  ...(values.under !== undefined && { under: Number(values.mix) }),
  things,
  blocks: values.block.map((text) => parse(text)),
  // Several people who move: a row for each, their seconds side by side. At one second they are side by side themselves.
  across: values.across || (orders.length > 0 && people.length > 1),
  ...(orders.length > 0 && several(seconds) && { wrap: seconds.length }),
  ...(values.wrap !== undefined && { wrap: Number(values.wrap) }),
}

/** The newest headless shell that playwright has put on this computer. */
function browserPath(): string | undefined {
  const folder = join(process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(homedir(), '.cache/ms-playwright'))
  if (!existsSync(folder)) return undefined
  const shells = readdirSync(folder)
    .filter((name) => name.startsWith('chromium_headless_shell-'))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
  for (const shell of shells) {
    for (const inner of readdirSync(join(folder, shell))) {
      const file = join(folder, shell, inner, 'chrome-headless-shell')
      if (existsSync(file)) return file
    }
  }
  return undefined
}

const built = await Bun.build({ entrypoints: [join(root, 'scripts/shot-page.ts')], target: 'browser', minify: false })
if (!built.success) {
  console.error(built.logs.join('\n'))
  process.exit(1)
}
const script = await built.outputs[0]!.text()
const server = Bun.serve({
  port: 0,
  fetch(request) {
    const { pathname } = new URL(request.url)
    if (pathname === '/body.bin') return new Response(Bun.file(join(root, body)))
    if (pathname === '/under' && values.under) return new Response(Bun.file(values.under))
    if (pathname === '/page.js') return new Response(script, { headers: { 'content-type': 'text/javascript' } })
    return new Response('<!doctype html><body style="margin:0"><script type="module" src="/page.js"></script>', {
      headers: { 'content-type': 'text/html' },
    })
  },
})
const clock = performance.now()
const lap = (what: string) =>
  process.env.SHOT_TIMES && console.log(what, ((performance.now() - clock) / 1000).toFixed(1), 's')
const executablePath = browserPath()
const browser = await chromium.launch({
  headless: true,
  ...(executablePath && { executablePath }),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
})
try {
  lap('browser')
  const page = await browser.newPage()
  const problems: string[] = []
  page.on('console', (message) =>
    message.type() === 'error' ? problems.push(message.text()) : console.log(message.text()),
  )
  page.on('pageerror', (error) => problems.push(String(error)))
  await page.goto(`http://localhost:${server.port}/`)
  await page.waitForFunction('typeof window.draw === "function"', undefined, { timeout: 30_000 }).catch(() => {
    throw new Error(`The page did not start: ${problems.join('; ') || 'no message'}`)
  })
  lap('page')
  const picture = (await page.evaluate(
    (given) => (window as unknown as { draw(job: unknown): Promise<string> }).draw(given),
    job,
  )) as string
  lap('drawn')
  writeFileSync(values.out, Buffer.from(picture.split(',')[1]!, 'base64'))
  // A shader that does not compile still gives a picture, with a part missing: what the page complained of says why.
  if (problems.length) console.error(`The page had errors, the picture may be wrong:\n- ${problems.join('\n- ')}`)
  console.log(resolve(values.out))
} finally {
  await browser.close()
  server.stop(true)
}
