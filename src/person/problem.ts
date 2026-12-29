/** What is wrong with a person as data, for a host that shows it where it is in the file. */

/** What a warning is about, what matters most first. */
export const WARNING_KINDS = ['measure', 'face', 'wear', 'hair', 'color'] as const
export type WarningKind = (typeof WARNING_KINDS)[number]

export interface Problem {
  /** For a person or a model, with the field it is about: `body.height is 168 m: …`. */
  message: string
  /** An error: no figure until it is fixed. A warning: it grows, but looks wrong or does nothing. */
  severity: 'error' | 'warning'
  /** What a warning is about; an error has none. */
  kind?: WarningKind
  /** The way to it in the file, `['wear', 1, 'length']`: always to something that is there. */
  path: (string | number)[]
  /** The field it is about; when it is missing, `path` ends at the thing that needs it. */
  field?: string
}

/** A path as people write it: `wear[1].length`. */
export const nameOf = (path: Problem['path']): string =>
  path.reduce<string>((name, key) => (typeof key === 'number' ? `${name}[${key}]` : name ? `${name}.${key}` : key), '')

/** So many letters of an error are said. */
const LONGEST = 1000
/** What was thrown, in words: it may be anything, and even asking it may throw. */
export function reasonOf(thrown: unknown): string {
  try {
    const said = typeof thrown === 'object' && thrown !== null ? (thrown as { message?: unknown }).message : undefined
    return (typeof said === 'string' && said ? said : String(thrown)).slice(0, LONGEST)
  } catch {
    return 'it threw something that says nothing about itself'
  }
}

/** All of them in lines up to this many. */
export const MOST_WARNINGS = 8
/** Of each kind so many fields by their name. */
const NAMED = 5

/**
 * Problems as lines for an agent. Many of them mostly have few causes: then it is one line for each kind, with how
 * many, about which fields, and one of them in full.
 */
export function warningLines(problems: Problem[], most = MOST_WARNINGS): string[] {
  if (problems.length <= most) return problems.map(({ message }) => message)
  return ([undefined, ...WARNING_KINDS] as const).flatMap((kind) => {
    const some = problems.filter((one) => one.kind === kind)
    if (!some.length) return []
    const first = some[0]!
    const label = kind ?? 'error'
    if (some.length === 1) return [`${label} (1): ${first.message}`]
    const names = [...new Set(some.map(({ path }) => nameOf(path)).filter(Boolean))]
    const named = names.slice(0, NAMED).join(', ') + (names.length > NAMED ? ', …' : '')
    return [`${label} (${some.length})${named && `: ${named}`}; the first: ${first.message}`]
  })
}
