export type * from './types.js'
export { type CheckOptions, checkPerson, readPerson } from './check.js'
export { MOST_WARNINGS, nameOf, type Problem, WARNING_KINDS, type WarningKind, warningLines } from './problem.js'
export { PERSON_SCHEMA } from './schema.js'
export {
  BUILDS,
  COLOR_NAMES,
  GARMENT_KINDS,
  HAIR_STYLES,
  type JsonSchema,
  LOOKS,
  MEASURE_NAMES,
  type MeasureRange,
  MEASURES,
  NECKS,
  USUAL,
  WALKS,
} from './shapes.js'
export {
  type LookProgram,
  nameOfProgram,
  nameOfWearProgram,
  programOf,
  type WearProgramRef,
  wearProgramsOf,
} from './look.js'
export { hairOf, seedOf, wearOf } from './usual.js'
export { chance, mm, normal, pick, whole, type Who, within } from './dice.js'
export { type Example, EXAMPLES } from './examples.js'
export { personGuide } from './guide.js'
