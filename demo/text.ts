import { isMap, parseDocument } from 'yaml'

export type Path = readonly (string | number)[]

/** A person's text read: the object, or the line that can't be read. */
export function readText(text: string): { value: unknown } | { error: string } {
  const doc = parseDocument(text, { prettyErrors: true })
  const first = doc.errors[0]
  if (first) return { error: `line ${first.linePos?.[0].line ?? '?'}: ${first.message.split('\n')[0]}` }
  return { value: doc.toJS() ?? {} }
}

/** What the text has at a path, or undefined. */
export function fieldOf(value: unknown, path: Path): unknown {
  let at = value
  for (const key of path) {
    if (at === null || typeof at !== 'object') return undefined
    at = (at as Record<string | number, unknown>)[key]
  }
  return at
}

/** The text with one field set, or removed with `undefined`; comments and the order of the rest stay. */
export function withField(text: string, path: Path, value: unknown): string {
  const doc = parseDocument(text)
  if (doc.errors.length) return text
  if (!isMap(doc.contents)) doc.contents = doc.createNode({}) as unknown as typeof doc.contents
  if (value === undefined) {
    doc.deleteIn(path)
    // A block that lost its last field goes too: `face: {}` says nothing.
    for (let depth = path.length - 1; depth > 0; depth--) {
      const parent = doc.getIn(path.slice(0, depth))
      if (isMap(parent) && parent.items.length === 0) doc.deleteIn(path.slice(0, depth))
      else break
    }
  } else {
    doc.setIn(path, typeof value === 'string' && value.startsWith('#') ? quoted(doc, value) : value)
  }
  return doc.toString({ flowCollectionPadding: true, lineWidth: 100 })
}

/** A colour in quotes: bare, YAML reads `#d9a07e` as a comment. */
function quoted(doc: ReturnType<typeof parseDocument>, value: string) {
  const node = doc.createNode(value) as { type?: string }
  node.type = 'QUOTE_DOUBLE'
  return node
}
