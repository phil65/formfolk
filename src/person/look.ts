/** A look or garment that is a program: which file it is, and what it is told. */
import { fileMistake, isOptionName, isOptionValue, isRecord, USUAL, wearFileMistake } from './shapes.js'
import type { Color, FigureFile, LookValues, Person, WearFile } from './types.js'

export interface LookProgram {
  /**
   * The file as the text names it: `figures/blocks.figure.ts` and `../styles/blocks.figure.ts` from where the text is,
   * `/styles/blocks.figure.ts` from a root. Only how it is written is checked: the host says where it may lead.
   */
  from: FigureFile
  /** Its name without folder and ending, `blocks`: for `FigureProgram.name`, which its dice go by. */
  name: string
  /** What the text sets of its options. */
  values: LookValues
}

export interface WearProgramRef {
  /** Position in `person.wear`. */
  index: number
  /** The file as the text names it, e.g. `cape.wear.ts` or `wear/cape.wear.ts`. */
  from: WearFile
  /** Its name without folder and ending, `cape`: for `WearProgram.name`, which its dice go by. */
  name: string
  /** Base color of the garment entry, or the usual color. */
  color: Color
  /** Fit of the garment entry, or the usual fit. */
  fit: number
  /** What the text sets of its options. */
  values: LookValues
}

/** What of some data can be told to a program: values of one word or number each, by names an option can have. */
export const valuesIn = (given: unknown): LookValues =>
  Object.fromEntries(
    Object.entries(isRecord(given) ? given : {}).filter(
      (one): one is [string, LookValues[string]] => isOptionName(one[0]) && isOptionValue(one[1]),
    ),
  )

/**
 * The program that draws somebody, for the host that finds and runs it; nothing for a look that formfolk builds. It may be
 * asked about data that is not checked yet: a look with a mistake in it names no program, and `checkPerson` says why.
 */
export function programOf(person: Pick<Person, 'look'> | null | undefined): LookProgram | undefined {
  const look: unknown = person?.look
  const { from, values } = isRecord(look) ? look : { from: look }
  if (typeof from !== 'string' || fileMistake('look', from)) return undefined
  return { from: from as FigureFile, name: nameOfProgram(from), values: valuesIn(values) }
}

/** `figures/blocks.figure.ts` is `blocks`. */
export const nameOfProgram = (file: string): string => file.replace(/^.*[/\\]/s, '').replace(/\.figure\.[jt]s$/, '')

/** `wear/cape.wear.ts` is `cape`. */
export const nameOfWearProgram = (file: string): string => file.replace(/^.*[/\\]/s, '').replace(/\.wear\.[jt]s$/, '')

/**
 * All custom `.wear.ts` garment programs named in a person's `wear`, for the host that finds and runs them.
 * Entries with a mistake in `from` are skipped (`checkPerson` says why).
 */
export function wearProgramsOf(person: Pick<Person, 'wear'> | null | undefined): WearProgramRef[] {
  const list: unknown = person?.wear
  if (!Array.isArray(list)) return []
  const refs: WearProgramRef[] = []
  list.forEach((item, index) => {
    if (!isRecord(item) || item.kind !== 'custom') return
    if (typeof item.from !== 'string' || wearFileMistake('from', item.from)) return
    refs.push({
      index,
      from: item.from as WearFile,
      name: nameOfWearProgram(item.from),
      color: typeof item.color === 'string' ? item.color : USUAL.custom.color,
      fit: typeof item.fit === 'number' && Number.isFinite(item.fit) ? item.fit : USUAL.fit,
      values: valuesIn(item.values),
    })
  })
  return refs
}
