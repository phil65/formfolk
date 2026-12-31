/** What a person's text says that a puppet has no place for. */
import { nameOf, type Problem, type WarningKind } from '../person/problem.js'
import { sortOf } from '../person/shapes.js'
import type { Bottom, Dress, Neck, Person, Top } from '../person/types.js'
import { SHOWN_MEASURES } from './sizes.js'

const warning = (kind: WarningKind, path: Problem['path'], why: string): Problem => ({
  message: `${nameOf(path)} does not show on a puppet: ${why}`,
  ...{ severity: 'warning', kind, path, field: String(path.at(-1)) },
})

const NOT_IN_A_FACE: Record<string, string> = {
  'jaw.chin': 'the head is one round shape; jaw.width and jaw.height show',
  'cheeks.width': 'cheeks are part of the round head; cheeks.full and shape.width show',
}

/** Fields that are written and do nothing on a puppet, as warnings with what does show instead: for `checkPerson`. */
export function puppetNotes(person: Person): Problem[] {
  const { body = {}, face = {}, style = {}, hair = {}, wear = [] } = person
  const measures = Object.entries(body)
    .filter(([, value]) => value !== undefined)
    .map(([name]) => name)
    .filter((name) => name !== 'build' && name !== 'seed' && !SHOWN_MEASURES.includes(name as never))
    .map((name) =>
      warning(
        'measure',
        ['body', name],
        name === 'neck' ? 'its head sits on its shoulders' : 'chest, waist and hip shape the trunk',
      ),
    )
  const fields = Object.entries(NOT_IN_A_FACE).flatMap(([name, why]) => {
    const [group, field] = name.split('.') as [string, string]
    const written = (face as Record<string, Record<string, unknown>>)[group]?.[field]
    return written === undefined ? [] : [warning('face', ['face', group, field], why)]
  })
  const plain = style.plain === undefined ? [] : [warning('face', ['style', 'plain'], 'its face is as plain as can be')]
  const locks = (['length', 'volume', 'part'] as const)
    .filter((name) => hair[name] !== undefined && !SHOWN_HAIR[hair.style ?? 'crop']?.includes(name))
    .filter(() => hair.style !== 'bald')
    .map((name) => warning('hair', ['hair', name], `the style ${hair.style ?? 'crop'} is cut without it`))
  const first = wear.findIndex(({ kind }) => sortOf(kind) === 'top' || sortOf(kind) === 'dress')
  const deepNecks: readonly Neck[] = ['v', 'scoop', 'square']
  const worn = wear.flatMap((garment, i) => {
    const out: Problem[] = []
    if (garment.kind === 'custom') {
      out.push(warning('wear', ['wear', i], 'custom .wear.ts garments work on natural bodies, not on puppets'))
      return out
    }
    if (
      (sortOf(garment.kind) === 'top' || sortOf(garment.kind) === 'dress') &&
      i !== first &&
      (garment as Top | Dress).neck !== undefined &&
      deepNecks.includes((garment as Top | Dress).neck!)
    ) {
      out.push(warning('wear', ['wear', i, 'neck'], 'only the innermost top is cut deep, what is over it closes'))
    }
    if ((garment.kind === 'skirt' || garment.kind === 'dress') && ((garment as Bottom | Dress).pleats ?? 0) > 0) {
      out.push(warning('wear', ['wear', i, 'pleats'], 'a puppet skirt is a smooth cone without pleats'))
    }
    return out
  })
  return [...measures, ...fields, ...plain, ...locks, ...worn]
}

/** Which of its fields each hair style shows. */
const SHOWN_HAIR: Record<string, readonly string[]> = {
  ...{ buzz: ['length'], crop: ['length', 'volume'], side: ['volume', 'part'], bob: ['length', 'volume', 'part'] },
  ...{
    long: ['length', 'volume', 'part'],
    bun: ['volume'],
    ponytail: ['length', 'volume'],
    curls: ['length', 'volume'],
  },
}
