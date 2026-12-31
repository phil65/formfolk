/** What `src/person/examples.ts` must be; `bun scripts/format.ts` writes it, and `docs/format.md`. */
export interface ExampleFile {
  file: string
  text: string
}

const literal = (text: string) => `${'`'}${text.replace(/[\\`$]/g, '\\$&')}${'`'}`
/** As the formatter writes a text: single quotes, unless that takes more escapes. */
const quote = (text: string) =>
  text.includes("'") && !text.includes('"') ? JSON.stringify(text) : `'${text.replace(/[\\']/g, '\\$&')}'`
/** A field, on a line of its own where it gets longer than the formatter allows. */
function line(key: string, text: string): string {
  const one = `    ${key}: ${quote(text)},`
  return one.length > 120 ? `    ${key}:\n      ${quote(text)},` : one
}

function entry({ file, text }: ExampleFile): string {
  const about = /^#\s*(.*)$/m.exec(text)?.[1] ?? ''
  const name = file.replace(/\.person\.yaml$/, '')
  const lines = [line('name', name), line('file', file), line('about', about)]
  return `  {\n${lines.join('\n')}\n    text: ${literal(text)},\n  },`
}

const sorted = (files: ExampleFile[]) => files.toSorted((a, b) => a.file.localeCompare(b.file))
/** A person on each line. */
const peopleOf = (files: ExampleFile[]): string =>
  `[\n${sorted(files)
    .map(({ text }) => JSON.stringify(Bun.YAML.parse(text)))
    .join(',\n')}\n]`

export const examplesFile = (
  files: ExampleFile[],
): string => `/** Written by \`bun scripts/format.ts\` from examples/*.person.yaml. */
import type { Person } from './types.js'

export interface Example {
  /** \`anna\`. */
  name: string
  /** \`anna.person.yaml\`. */
  file: string
  /** Who it is, in a sentence. */
  about: string
  /** The file as it is. */
  text: string
}

/** People that show the format at work, each valid. */
export const EXAMPLES: readonly Example[] = [
${sorted(files).map(entry).join('\n')}
]

/** The same people as data, in this order. */
export const EXAMPLE_PEOPLE: readonly Person[] = JSON.parse(${literal(peopleOf(files))})
`

export async function exampleFiles(root: string): Promise<ExampleFile[]> {
  const names = [...new Bun.Glob('*.person.yaml').scanSync(`${root}/examples`)]
  return Promise.all(names.map(async (file) => ({ file, text: await Bun.file(`${root}/examples/${file}`).text() })))
}

// ── The guide for writers of figure programs ────────────────────────────────

/** From this line on `src/program/types.ts` is shown. */
const SHOWN_FROM = '// The guide for writers shows this file from here on.\n'

/** What `src/program/shown.ts` must be: the types and the small program that the guide shows, as they are in their files. */
export async function shownFile(root: string): Promise<string> {
  const read = (file: string) => Bun.file(`${root}/${file}`).text()
  const [draft, program, person, example] = await Promise.all([
    read('src/draft/types.ts'),
    read('src/program/types.ts'),
    read('src/person/types.ts'),
    read('examples/figures/pegs.figure.ts'),
  ])
  const after = (text: string, mark: string) => text.slice(text.indexOf(mark) + mark.length).trim()
  const worn = person.slice(person.indexOf('export interface Hair {'), person.indexOf('export type Build =')).trim()
  // Without the head of the file and its imports.
  const own = draft.slice(draft.indexOf('export interface Draft {')).trim()
  const constant = (name: string, about: string, text: string) =>
    `/** ${about} */\nexport const ${name} = ${literal(text)}\n`
  return `/** Written by \`bun scripts/format.ts\` from the files themselves: what \`figureGuide\` shows of them. */

${constant('DRAFT_TYPES', '`src/draft/types.ts`.', own)}
${constant('PROGRAM_TYPES', '`src/program/types.ts`, and what it takes from `src/person/types.ts`.', `${after(program, SHOWN_FROM)}\n\n${worn}`)}
${constant('SMALL_PROGRAM', '`examples/figures/pegs.figure.ts`.', example.trim())}`
}

// ── The guide for writers of garment programs ───────────────────────────────

/** What `src/wear/shown.ts` must be: `Piece` types, `HeardBody` types, and the small cape example. */
export async function wearShownFile(root: string): Promise<string> {
  const read = (file: string) => Bun.file(`${root}/${file}`).text()
  const [piece, program, example] = await Promise.all([
    read('src/wear/piece.ts'),
    read('src/wear/program-types.ts'),
    read('examples/wear/cape.wear.ts'),
  ])
  const after = (text: string, mark: string) => text.slice(text.indexOf(mark) + mark.length).trim()
  const ownPiece = piece.slice(piece.indexOf('export type Side')).trim()
  const constant = (name: string, about: string, text: string) =>
    `/** ${about} */\nexport const ${name} = ${literal(text)}\n`
  return `/** Written by \`bun scripts/format.ts\` from the files themselves: what \`wearGuide\` shows of them. */

${constant('PIECE_TYPES', '`src/wear/piece.ts`.', ownPiece)}
${constant('WEAR_PROGRAM_TYPES', '`src/wear/program-types.ts`.', after(program, SHOWN_FROM))}
${constant('SMALL_WEAR_PROGRAM', '`examples/wear/cape.wear.ts`.', example.trim())}`
}
