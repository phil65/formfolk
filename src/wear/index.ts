export {
  checkPieces,
  MAX_EASE,
  MAX_PIECES,
  MAX_PLEATS,
  MAX_REGIONS,
  MAX_RINGS,
  MAX_SMOOTH,
  MAX_WEAR_VERTICES,
  readPieces,
} from './check.js'
export { WEAR_GUIDE_PARTS, wearGuide, type WearGuidePart } from './guide.js'
export { heardBodyOf, wearDice, type WearProgram, wearRollOf } from './hear.js'
export type { Cut, Falls, Neckline, Piece, Pleats, Region, Ring, Side, Solid, Sole } from './piece.js'
export type { HeardBody, WearDice, WearFunction, WearOption, WearOptions } from './program-types.js'
export { type Dressed, runWearProgram, type RunWearOptions, type WearProblem } from './program.js'
export { tryWearProgram, WEAR_TEST_PEOPLE, type WearTrial, type WearTrialOptions, type WearTrialRun } from './trial.js'
export { type CustomWearMap, layersOf, piecesOf, wear, wearWith, type Worn } from './wear.js'
