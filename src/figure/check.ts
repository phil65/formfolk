import { ACTED_SHAPES } from '../act/shapes.js'
import { JOINTS, SHAPES } from '../model/names.js'
import type { Problem } from '../person/problem.js'
import { MEASURE_NAMES, WALKS } from '../person/shapes.js'
import { MATERIAL_KINDS } from './pack.js'
import type { Figure, Part, Skeleton } from './types.js'

/** Metres a figure may be high: below and above something went wrong with its units. */
const HEIGHTS = [0.3, 3] as const
/** So many of one kind are named in a message. */
const NAMED = 8

const error = (message: string, path: Problem['path']): Problem => ({ message, severity: 'error', path })
const some = (names: readonly (string | number)[]): string =>
  names.slice(0, NAMED).join(', ') + (names.length > NAMED ? `, … (${names.length})` : '')

const finite = (...numbers: readonly number[]) => numbers.every(Number.isFinite)
/** A place or a way: three numbers, none missing. */
const three = (...all: readonly (readonly number[])[]) => all.every((one) => one.length === 3 && finite(...one))

/** What is wrong with the joints alone: what an actor asks before it turns any. */
export function jointProblems({ joints }: Skeleton): Problem[] {
  const path = ['skeleton', 'joints']
  const problems: Problem[] = []
  const names = joints.map(({ name }) => name)
  const lacking = JOINTS.filter((name) => !names.includes(name))
  if (lacking.length) {
    problems.push(
      error(
        `the skeleton has no joint ${some(lacking)}: an actor finds all ${JOINTS.length} by their names (JOINTS), and one that is missing would turn the hips`,
        path,
      ),
    )
  }
  const twice = [...new Set(names.filter((name, j) => names.indexOf(name) !== j))]
  if (twice.length) problems.push(error(`the skeleton has the joint ${some(twice)} more than once`, path))
  const unknown = names.filter((name) => !(JOINTS as readonly string[]).includes(name))
  if (unknown.length) {
    problems.push(error(`the skeleton has a joint ${some(unknown)} that nothing turns: the names are JOINTS`, path))
  }
  const other = problems.length ? -1 : names.findIndex((name, j) => name !== JOINTS[j])
  if (other >= 0) {
    problems.push(
      error(
        `the joint at place ${other} is ${names[other]}, JOINTS has ${JOINTS[other]} there: the joints come in the order of JOINTS, a stage finds them by their place`,
        [...path, other],
      ),
    )
  }
  joints.forEach(({ name, parent, rest, axis }, j) => {
    if (j === 0 ? parent !== -1 : !Number.isInteger(parent) || parent < 0 || parent >= j) {
      const wanted =
        j === 0
          ? 'the first joint is carried by nothing, its parent is -1'
          : `parents come first, so it is 0 to ${j - 1}`
      problems.push(error(`the joint ${name} has the parent ${parent}: ${wanted}`, [...path, j]))
    }
    if (!three(rest, axis)) {
      problems.push(
        error(`the joint ${name} rests at ${rest.join(', ')} with the axis ${axis.join(', ')}`, [...path, j]),
      )
    }
  })
  return problems
}

function skinningProblems({ joints, skinning }: Skeleton): Problem[] {
  const path = ['skeleton', 'skinning']
  const problems: Problem[] = []
  if (skinning.length > 256) {
    problems.push(
      error(`there are ${skinning.length} skinning joints: a vertex names them in a byte, so up to 256`, path),
    )
  }
  const inJoints = (j: number) => Number.isInteger(j) && j >= 0 && j < joints.length
  skinning.forEach(({ follows, driver, fraction, drape }, d) => {
    if (!inJoints(follows) || (driver !== -1 && !inJoints(driver)) || !finite(fraction)) {
      problems.push(
        error(
          `the skinning joint ${d} follows the joint ${follows} and is driven by ${driver}, by ${fraction}: there are ${joints.length} joints, and -1 is no driver`,
          [...path, d],
        ),
      )
      return
    }
    if (!drape) return
    const { on, rest, toward, never = [0, 0, 0], lies = [1, 1, 0], lines } = drape
    const wrong: string[] = []
    if (!Number.isInteger(on) || on < -1 || on >= d)
      wrong.push(`it hangs on ${on}, which is -1 or a skinning joint before it`)
    if (!three(rest, toward, never, lies)) wrong.push('its rest, toward, never and lies are three numbers each')
    if (!lines.length) wrong.push('it has no lines that push it')
    for (const { from, to, by, less } of lines) {
      if (!inJoints(from) || !inJoints(to) || !inJoints(by) || !finite(less)) {
        wrong.push(`a line from ${from} to ${to} by ${by} names a joint that is not there`)
      } else if (joints[from]!.rest.every((n, axis) => n === joints[to]!.rest[axis])) {
        wrong.push(`a line from ${from} to ${to} has no length`)
      }
    }
    if (wrong.length) problems.push(error(`the joint of free cloth ${d}: ${wrong.join('; ')}`, [...path, d, 'drape']))
  })
  return problems
}

/** Lengths an actor walks and sits by: none of them can be nothing. */
const ACTED_MEASURES = ['inseam', 'thigh'] as const

/** What a measure of a figure may be, in metres. */
export function measureRange(name: string): readonly [low: number, high: number] {
  if (name === 'height' || name === 'eyeHeight') return HEIGHTS
  if (name === 'soleHeight') return [0, 0.5]
  if (name === 'seat') return [0, 1]
  return [(ACTED_MEASURES as readonly string[]).includes(name) ? 0.01 : 0, HEIGHTS[1]]
}

function measureProblems({ measures, manner }: Figure): Problem[] {
  const problems: Problem[] = []
  const outside = (name: string, value: number | undefined, least = '') => {
    const [low, high] = measureRange(name)
    if (value === undefined || !(value >= low && value <= high)) {
      problems.push(error(`measures.${name} is ${value}: metres ${least}from ${low} to ${high}`, ['measures', name]))
    }
  }
  outside('height', measures.height)
  outside('eyeHeight', measures.eyeHeight)
  outside('soleHeight', measures.soleHeight)
  if (measures.seat !== undefined) outside('seat', measures.seat)
  for (const name of MEASURE_NAMES) {
    if (name === 'height') continue
    const acted = (ACTED_MEASURES as readonly string[]).includes(name)
    outside(name, measures[name], acted ? 'an actor steps and sits by, ' : '')
  }
  if (!WALKS.includes(manner)) {
    problems.push(error(`manner is ${String(manner)}: one of ${WALKS.join(', ')}`, ['manner']))
  }
  return problems
}

function partProblems(part: Part, p: number, skinning: number): Problem[] {
  const path = ['parts', p]
  const { name, positions, normals, colors, joints, weights, index, moving, shapes } = part
  const vertices = positions.length / 3
  const sizes: [string, number, number][] = [
    ['normals', normals.length, vertices * 3],
    ['colors', colors.length, vertices * 3],
    ['joints', joints.length, vertices * 4],
    ['weights', weights.length, vertices * 4],
  ]
  const wrong = sizes.filter(([, has, needs]) => has !== needs)
  if (!Number.isInteger(vertices) || index.length % 3 !== 0 || wrong.length) {
    const said = wrong.map(([field, has, needs]) => `${field} has ${has} numbers and needs ${needs}`)
    // What follows reads by these sizes: one message, and nothing else of this part.
    return [
      error(
        `the part ${name} has ${positions.length} numbers in positions and ${index.length} in index, three for each vertex and each triangle${said.length ? `; ${said.join(', ')}` : ''}`,
        path,
      ),
    ]
  }
  const problems: Problem[] = []
  const { kind, roughness } = part.material
  if (!MATERIAL_KINDS.includes(kind) || !(roughness >= 0 && roughness <= 1)) {
    problems.push(
      error(
        `the part ${name} is of ${String(kind)} with a roughness of ${roughness}: one of ${MATERIAL_KINDS.join(', ')}, and 0 to 1`,
        [...path, 'material'],
      ),
    )
  }
  const count = (array: ArrayLike<number>, bad: (value: number) => boolean): number => {
    let n = 0
    for (let i = 0; i < array.length; i++) if (bad(array[i]!)) n++
    return n
  }
  const broken = count(positions, (v) => !Number.isFinite(v)) + count(normals, (v) => !Number.isFinite(v))
  if (broken)
    problems.push(error(`the part ${name} has ${broken} numbers in positions and normals that are none`, path))
  const outside = count(index, (v) => v >= vertices)
  if (outside) {
    problems.push(
      error(`the part ${name} has ${outside} corners in index beyond its ${vertices} vertices`, [...path, 'index']),
    )
  }
  const nowhere = count(joints, (j) => j >= skinning)
  if (nowhere) {
    problems.push(
      error(`the part ${name} names skinning joints beyond the ${skinning} there are, ${nowhere} times`, [
        ...path,
        'joints',
      ]),
    )
  }
  let sums = 0
  for (let v = 0; v < vertices; v++) {
    if (weights[v * 4]! + weights[v * 4 + 1]! + weights[v * 4 + 2]! + weights[v * 4 + 3]! !== 255) sums++
  }
  if (sums) {
    problems.push(
      error(`the part ${name} has ${sums} vertices whose four weights do not sum to 255`, [...path, 'weights']),
    )
  }
  if (!Number.isInteger(moving) || moving < 0 || moving > Math.min(vertices, 65536)) {
    problems.push(
      error(`the part ${name} says ${moving} of its ${vertices} vertices move with the face: up to 65536 of them`, [
        ...path,
        'moving',
      ]),
    )
  }
  shapes.forEach(({ shape, vertices: moved, deltas }, s) => {
    const at = [...path, 'shapes', s]
    if (!Number.isInteger(shape) || shape < 0 || shape >= SHAPES.length) {
      problems.push(
        error(`the part ${name} has a face shape ${shape}: they are 0 to ${SHAPES.length - 1} (SHAPES)`, at),
      )
    } else if (
      deltas.length !== moved.length * 3 ||
      count(moved, (v) => v >= moving) ||
      count(deltas, (v) => !Number.isFinite(v))
    ) {
      problems.push(
        error(
          `the part ${name} has a face shape ${SHAPES[shape]} with ${moved.length} vertices and ${deltas.length} numbers: three each, none broken, and vertices among the first ${moving}`,
          at,
        ),
      )
    }
  })
  return problems
}

/**
 * A built figure as data: what drawing, packing and acting count on. An error: it can not be drawn or moved as it is.
 * A warning: it can, and shows less. For whoever builds figures another way than `buildFigure` does.
 */
export function checkFigure(figure: Figure): Problem[] {
  const { skeleton, parts } = figure
  const problems = [...jointProblems(skeleton), ...skinningProblems(skeleton), ...measureProblems(figure)]
  if (!parts.length) problems.push(error('the figure has no parts: nothing to draw', ['parts']))
  parts.forEach((part, p) => problems.push(...partProblems(part, p, skeleton.skinning.length)))
  if (problems.length) return problems

  const moved = new Set(parts.flatMap(({ shapes }) => shapes.map(({ shape }) => shape)))
  const still = ACTED_SHAPES.filter((name) => !moved.has(SHAPES.indexOf(name)))
  if (!still.length) return []
  return [
    {
      message: `no part moves with the face shape ${some(still)}: an actor uses ${still.length === 1 ? 'it' : 'them'} for feelings, speech, looking and blinking, which show less`,
      severity: 'warning',
      path: ['parts'],
    },
  ]
}
