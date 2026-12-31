export { nearestSkin, type PartGiven, partOn } from './bind.js'
export { buildFigure, type BuildOptions, growBody, type GrownBody, type Made, type Maker, needsModel } from './build.js'
export { checkFigure } from './check.js'
export { describeFigure } from './describe.js'
export { normalsOf } from './mesh.js'
export { express, type MoodName, MOODS } from './moods.js'
export { gunzip, gzip, MATERIAL_KINDS, packFigure, type PackOptions, packShapes, unpackFigure } from './pack.js'
export {
  aim,
  bend,
  grounded,
  jointsOf,
  type Placed,
  placed,
  posed,
  type PoseName,
  POSES,
  restPose,
  shaped,
  standPose,
  turn,
  turnOf,
} from './pose.js'
export { about, between, times, turned } from './math.js'
export type { BodyFacts, Figure, FigureMeasures, MaterialKind, Part, Pose, Quat, Skeleton, Vec3 } from './types.js'
