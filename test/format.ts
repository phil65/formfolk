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

export const examplesFile = (
  files: ExampleFile[],
): string => `/** Written by \`bun scripts/format.ts\` from examples/*.person.yaml. */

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
${files
  .toSorted((a, b) => a.file.localeCompare(b.file))
  .map(entry)
  .join('\n')}
]
`

export async function exampleFiles(root: string): Promise<ExampleFile[]> {
  const names = [...new Bun.Glob('*.person.yaml').scanSync(`${root}/examples`)]
  return Promise.all(names.map(async (file) => ({ file, text: await Bun.file(`${root}/examples/${file}`).text() })))
}
