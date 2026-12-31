import { brows, hair, lashes } from '../hair/index.js'
import { GROUPS, type GroupName, JOINTS } from '../model/names.js'
import { dataOf, type Model, type ModelData, type ModelPart } from '../model/read.js'
import { type BodySolution, type FaceSolution, solvePerson } from '../model/solve.js'
import { programOf } from '../person/look.js'
import { USUAL } from '../person/shapes.js'
import type { Person, Style } from '../person/types.js'
import { buildPuppet } from '../puppet/build.js'
import { type CustomWearMap, wear, wearWith } from '../wear/wear.js'
import { colorsOf } from './colors.js'
import { normalsOf } from './mesh.js'
import type { BodyFacts, Figure, FigureMeasures, MaterialKind, Part, Skeleton, Vec3 } from './types.js'

/**
 * What a maker of clothes or hair gives back: its parts, which of the skin's triangles they cover (1 for each that
 * need not be drawn, in the order of `facts.index`), and by how much the person stands higher (soles).
 */
export interface Made {
  parts: Part[]
  hidden?: Uint8Array
  lift?: number
}
/** `made` are the parts of the makers before it: hair lies on the clothes. */
export type Maker = (facts: BodyFacts, person: Person, made?: readonly Part[]) => Made

/** Who adds parts to the bare body, in this order. Clothes and hair put their maker here. */
export const MAKERS: Maker[] = [wear, hair, brows, lashes]

const MATERIALS: Record<ModelPart['name'], { kind: MaterialKind; roughness: number }> = {
  skin: { kind: 'skin', roughness: 0.72 },
  eyes: { kind: 'eye', roughness: 0.2 },
  teeth: { kind: 'tooth', roughness: 0.3 },
  tongue: { kind: 'skin', roughness: 0.4 },
}

const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x))
const smooth = (x: number) => x * x * (3 - 2 * x)

/** The body's shape in the A-pose: every vertex and joint of the model for these amounts of its modes. */
function shapeOf(model: ModelData, amounts: Float64Array): { positions: Float32Array; joints: Float32Array } {
  const n = model.vertices
  const sum = Float64Array.from(model.positions)
  const joints = Float64Array.from(model.joints)
  amounts.forEach((amount, mode) => {
    if (amount === 0) return
    const by = amount * model.step
    const from = mode * n * 3
    for (let i = 0; i < n * 3; i++) sum[i]! += by * model.modes[from + i]!
    const j = mode * joints.length
    for (let i = 0; i < joints.length; i++) joints[i]! += amount * model.jointModes[j + i]!
  })
  return { positions: Float32Array.from(sum), joints: Float32Array.from(joints) }
}

interface Shape {
  positions: Float32Array
  joints: Float32Array
  /** How much larger than natural each vertex's surroundings are. */
  scale: Float32Array
}

/** For each vertex, how much of it hangs on these joints: 0 to 1. */
function shareOf(model: ModelData, joints: ReadonlySet<number>): Float32Array {
  const out = new Float32Array(model.vertices)
  for (let v = 0; v < model.vertices; v++) {
    let sum = 0
    for (let k = 0; k < 4; k++) {
      if (joints.has(model.skinning.follows[model.skinJoints[v * 4 + k]!]!)) sum += model.skinWeights[v * 4 + k]!
    }
    out[v] = sum / 255
  }
  return out
}

const jointsNamed = (test: (name: string) => boolean): number[] => JOINTS.flatMap((name, j) => (test(name) ? [j] : []))

/** Makes a part of the body larger about a point: vertices by their share, joints inside it wholly. */
function grow(shape: Shape, pivot: number, factor: number, share: Float32Array, inside: readonly number[]): void {
  if (factor === 1) return
  const { positions, joints, scale } = shape
  const c = [joints[pivot * 3]!, joints[pivot * 3 + 1]!, joints[pivot * 3 + 2]!]
  for (let v = 0; v < share.length; v++) {
    const by = share[v]! * (factor - 1)
    if (by === 0) continue
    for (let a = 0; a < 3; a++) positions[v * 3 + a]! += by * (positions[v * 3 + a]! - c[a]!)
    scale[v]! *= 1 + by
  }
  for (const j of inside) for (let a = 0; a < 3; a++) joints[j * 3 + a]! += (factor - 1) * (joints[j * 3 + a]! - c[a]!)
}

/**
 * Larger eyes. Each eyeball and its lids grow about a point at the front of the eye. Around them the skin only slides
 * along itself, less and less with the distance: so the lids stay on the ball and the face keeps its shape, without a
 * rim where the growing ends.
 */
function growEyes(model: ModelData, shape: Shape, factor: number): void {
  if (factor === 1) return
  const { positions, joints, scale } = shape
  const eyes = model.parts.find((part) => part.name === 'eyes')!
  const skin = model.parts.find((part) => part.name === 'skin')!
  const normals = normalsOf(
    positions.subarray(0, skin.count * 3),
    model.index.subarray(skin.indexStart, skin.indexStart + skin.indexCount),
  )
  const head = shareOf(model, new Set(jointsNamed((name) => name === 'head' || name.endsWith('_eye'))))
  const moves = new Float32Array(positions.length)
  for (const side of ['left_eye', 'right_eye'] as const) {
    const j = JOINTS.indexOf(side)
    const centre = [joints[j * 3]!, joints[j * 3 + 1]!, joints[j * 3 + 2]!]
    const from = (v: number, c: number[]) => [
      positions[v * 3]! - c[0]!,
      positions[v * 3 + 1]! - c[1]!,
      positions[v * 3 + 2]! - c[2]!,
    ]
    const mine = (v: number) => model.skinning.follows[model.skinJoints[v * 4]!] === j
    let radius = 0
    for (let v = eyes.start; v < eyes.start + eyes.count; v++) {
      if (!mine(v)) continue
      const [x, y, z] = from(v, centre)
      radius = Math.max(radius, Math.sqrt(x! * x! + y! * y! + z! * z!))
    }
    const pivot = [centre[0]!, centre[1]!, centre[2]! + 0.6 * radius]
    for (let v = eyes.start; v < eyes.start + eyes.count; v++) {
      if (!mine(v)) continue
      const rel = from(v, pivot)
      for (let a = 0; a < 3; a++) moves[v * 3 + a]! += (factor - 1) * rel[a]!
      scale[v]! *= factor
    }
    const near = 1.25 * radius
    for (let v = 0; v < skin.count; v++) {
      if (head[v]! < 0.5) continue
      const rel = from(v, pivot)
      const distance = Math.sqrt(rel[0]! * rel[0]! + rel[1]! * rel[1]! + rel[2]! * rel[2]!)
      const along = 1 - smooth(clamp((distance - near) / (4.2 * radius - near), 0, 1))
      if (along === 0) continue
      const whole = 1 - smooth(clamp((distance - near) / (2.1 * radius - near), 0, 1))
      const out = normals[v * 3]! * rel[0]! + normals[v * 3 + 1]! * rel[1]! + normals[v * 3 + 2]! * rel[2]!
      for (let a = 0; a < 3; a++) {
        const slide = rel[a]! - normals[v * 3 + a]! * out
        moves[v * 3 + a]! += (factor - 1) * (whole * rel[a]! + (along - whole) * slide)
      }
      scale[v]! *= 1 + (factor - 1) * whole
    }
    for (let a = 0; a < 3; a++) joints[j * 3 + a]! += (factor - 1) * (centre[a]! - pivot[a]!)
  }
  for (let i = 0; i < positions.length; i++) positions[i]! += moves[i]!
}

/** The most that the eyes alone grow in a face; beyond it the face around them grows too. */
const EYES_ALONE = 1.25

/**
 * The band of the face that holds the eyes, larger about the point between them: eyes, the bridge of the nose and
 * the temples together, fading out towards the mouth, the ears and the crown. Makes room for large eyes.
 */
function growEyeBand(model: ModelData, shape: Shape, factor: number): void {
  if (factor === 1) return
  const { positions, joints, scale } = shape
  const left = JOINTS.indexOf('left_eye')
  const right = JOINTS.indexOf('right_eye')
  const centre = [0, 1, 2].map((a) => (joints[left * 3 + a]! + joints[right * 3 + a]!) / 2)
  const apart = Math.abs(joints[left * 3]! - joints[right * 3]!)
  // About where the lids are, not the middle of the head: the eyes grow in the face, not out of it.
  centre[2]! += 0.19 * apart
  const near = 0.75 * apart
  const far = 1.9 * apart
  const head = shareOf(model, new Set(jointsNamed((name) => name === 'head' || name.endsWith('_eye'))))
  for (let v = 0; v < model.vertices; v++) {
    if (head[v]! < 0.5) continue
    const rel = [0, 1, 2].map((a) => positions[v * 3 + a]! - centre[a]!)
    const distance = Math.sqrt(rel[0]! * rel[0]! + rel[1]! * rel[1]! + rel[2]! * rel[2]!)
    const by = (factor - 1) * (1 - smooth(clamp((distance - near) / (far - near), 0, 1)))
    if (by === 0) continue
    for (let a = 0; a < 3; a++) positions[v * 3 + a]! += by * rel[a]!
    scale[v]! *= 1 + by
  }
  for (const j of [left, right]) {
    for (let a = 0; a < 3; a++) joints[j * 3 + a]! += (factor - 1) * (joints[j * 3 + a]! - centre[a]!)
  }
}

/** A drawing's proportions on a natural body: larger eyes, head, hands and feet. */
function styled(model: ModelData, shape: Shape, style: Style = {}): void {
  const eyes = style.eyes ?? 1
  const alone = eyes > 1 ? Math.min(EYES_ALONE, Math.sqrt(eyes)) : eyes
  growEyeBand(model, shape, eyes / alone)
  growEyes(model, shape, alone)
  const part = (pivot: string, inside: (name: string) => boolean, factor = 1) => {
    if (factor === 1) return
    const p = JOINTS.indexOf(pivot as (typeof JOINTS)[number])
    const within = jointsNamed(inside)
    grow(shape, p, factor, shareOf(model, new Set([p, ...within])), within)
  }
  part('head', (name) => name.endsWith('_eye'), style.head)
  for (const side of ['left', 'right']) {
    part(`${side}_hand`, (name) => name.startsWith(`${side}_hand_`), style.hands)
    part(`${side}_foot`, (name) => name === `${side}_toe_base`, style.feet)
  }
}

/** Puts the soles on the floor. */
function stood(model: ModelData, shape: Shape): void {
  let floor = Infinity
  for (let v = 0; v < model.parts[0]!.count; v++) floor = Math.min(floor, shape.positions[v * 3 + 1]!)
  for (let i = 1; i < shape.positions.length; i += 3) shape.positions[i]! -= floor
  for (let i = 1; i < shape.joints.length; i += 3) shape.joints[i]! -= floor
}

/** What the face shapes do to one part, in its own vertex numbers and with the style's sizes. */
function shapesOf(model: ModelData, part: ModelPart, scale: Float32Array): Part['shapes'] {
  const out: Part['shapes'] = []
  model.shapes.forEach(({ vertices, deltas }, shape) => {
    const mine: number[] = []
    for (let i = 0; i < vertices.length; i++) {
      const v = vertices[i]!
      if (v >= part.start && v < part.start + part.count) mine.push(i)
    }
    if (!mine.length) return
    const moved = new Float32Array(mine.length * 3)
    mine.forEach((i, at) => {
      const by = model.step * scale[vertices[i]!]!
      for (let a = 0; a < 3; a++) moved[at * 3 + a] = deltas[i * 3 + a]! * by
    })
    out.push({ shape, vertices: Uint16Array.from(mine, (i) => vertices[i]! - part.start), deltas: moved })
  })
  return out
}

/** The body of a person without clothes or hair: its parts, and the facts about its skin. */
export interface GrownBody {
  parts: Part[]
  facts: BodyFacts
  body: BodySolution
  face: FaceSolution
}

export function growBody(person: Person, model: Model): GrownBody {
  const data = dataOf(model)
  return grown(data, person, solvePerson(data, person), true)
}

/**
 * The model as it is for amounts of its modes, where GNM has it and not stood on the floor: for the test against
 * GNM's own code. Its measures are not taken.
 */
export function growModes(model: Model, amounts: Float64Array): GrownBody {
  const data = dataOf(model)
  return grown(data, {}, { ...solvePerson(data, {}), amounts }, false)
}

function grown(data: ModelData, person: Person, solution: ReturnType<typeof solvePerson>, stand: boolean): GrownBody {
  const shape: Shape = { ...shapeOf(data, solution.amounts), scale: new Float32Array(data.vertices).fill(1) }
  styled(data, shape, person.style)
  if (stand) stood(data, shape)
  const { positions, joints, scale } = shape

  const at = (j: number): Vec3 => [joints[j * 3]!, joints[j * 3 + 1]!, joints[j * 3 + 2]!]
  const skeleton: Skeleton = {
    joints: JOINTS.map((name, j) => ({
      name,
      parent: data.parents[j]!,
      rest: at(j),
      axis: [data.axes[j * 3]!, data.axes[j * 3 + 1]!, data.axes[j * 3 + 2]!],
    })),
    skinning: data.skinning.follows.map((follows, d) => ({
      follows,
      driver: data.skinning.driver[d]!,
      fraction: data.skinning.fraction[d]!,
    })),
  }
  const parts = data.parts.map((part): Part => {
    const index = Uint32Array.from(
      data.index.subarray(part.indexStart, part.indexStart + part.indexCount),
      (v) => v - part.start,
    )
    const own = positions.slice(part.start * 3, (part.start + part.count) * 3)
    return {
      name: part.name,
      material: MATERIALS[part.name],
      positions: own,
      normals: normalsOf(own, index),
      colors: colorsOf(data, part, own, index, person),
      joints: data.skinJoints.slice(part.start * 4, (part.start + part.count) * 4),
      weights: data.skinWeights.slice(part.start * 4, (part.start + part.count) * 4),
      index,
      moving: part.moving,
      shapes: shapesOf(data, part, scale),
    }
  })

  const eyeHeight = (at(JOINTS.indexOf('left_eye'))[1] + at(JOINTS.indexOf('right_eye'))[1]) / 2
  const measures: FigureMeasures = { ...solution.body.measures, eyeHeight, soleHeight: 0 }
  const skin = parts[0]!
  const count = data.parts[0]!.count
  const landmarks: Record<string, Vec3> = {}
  for (const [name, combo] of Object.entries(data.points)) {
    const p = [0, 0, 0]
    for (const [kind, i, weight] of combo) {
      const from = kind === 'vertex' ? positions : joints
      for (let a = 0; a < 3; a++) p[a]! += weight * from[i * 3 + a]!
    }
    landmarks[name] = [p[0]!, p[1]!, p[2]!]
  }
  const facts: BodyFacts = {
    positions: skin.positions,
    normals: skin.normals,
    index: skin.index,
    joints: skin.joints,
    weights: skin.weights,
    limb: data.limb.subarray(0, count),
    along: Float32Array.from(data.along.subarray(0, count), (x) => x / 65535),
    around: Float32Array.from(data.around.subarray(0, count), (x) => x / 65535),
    groups: Object.fromEntries(GROUPS.map((name) => [name, data.groups.get(name)!.subarray(0, count)])) as Record<
      GroupName,
      Uint8Array
    >,
    landmarks,
    moving: skin.moving,
    shapes: skin.shapes,
    skeleton,
    measures,
    scale: scale.subarray(0, count),
  }
  return { parts, facts, body: solution.body, face: solution.face }
}

/** Everything `lift` higher: a person on soles. */
function lifted(figure: Figure, lift: number): void {
  for (const part of figure.parts) for (let i = 1; i < part.positions.length; i += 3) part.positions[i]! += lift
  const higher = ([x, y, z]: Vec3): Vec3 => [x, y + lift, z]
  figure.skeleton.joints = figure.skeleton.joints.map((joint) => ({ ...joint, rest: higher(joint.rest) }))
  figure.skeleton.skinning = figure.skeleton.skinning.map((joint) =>
    joint.drape ? { ...joint, drape: { ...joint.drape, rest: higher(joint.drape.rest) } } : joint,
  )
  figure.measures.eyeHeight += lift
  figure.measures.soleHeight += lift
}

/** The skin without the triangles that something covers. */
function uncovered(skin: Part, hidden: Uint8Array): Part {
  const index = skin.index.filter((_, i) => !hidden[Math.floor(i / 3)])
  return { ...skin, index }
}

/**
 * Whether somebody grows from the body file: with `look: puppet` or a program for a look it need not be loaded. What is no person yet (an empty
 * file gives `null`) counts as one who does: `readPerson` then says what is wrong with it.
 */
export const needsModel = (person: Person | null | undefined): boolean =>
  (person?.look ?? USUAL.look) !== 'puppet' && !programOf(person)

/** Options for `buildFigure`. */
export interface BuildOptions {
  /**
   * Custom `.wear.ts` garment programs (sync) or pre-built `Piece[]` returned by a host sandbox,
   * keyed by the garment entry's `from` path (e.g. `'cape.wear.ts'`) or program name (`'cape'`).
   */
  wear?: CustomWearMap
}

/** Internal helper for `runWearProgram`: builds a figure and reports the exact `Part[]` built for each `wear` index. */
export function buildFigureTracked(
  person: Person,
  model: Model,
  options?: BuildOptions,
): { figure: Figure; wearParts: Map<number, Part[]> } {
  const wearParts = new Map<number, Part[]>()
  const { parts, facts } = growBody(person, model)
  const figure: Figure = {
    ...(person.name !== undefined && { name: person.name }),
    model: model.id,
    measures: facts.measures,
    manner: person.manner ?? USUAL.manner,
    skeleton: facts.skeleton,
    parts: [...parts],
  }
  const hidden = new Uint8Array(facts.index.length / 3)
  let lift = 0
  for (const make of MAKERS) {
    const made =
      make === wear
        ? wearWith(facts, person, options?.wear, wearParts)
        : make(facts, person, figure.parts.slice(parts.length))
    figure.parts.push(...made.parts)
    made.hidden?.forEach((covered, t) => {
      if (covered) hidden[t] = 1
    })
    lift += made.lift ?? 0
  }
  if (hidden.some(Boolean)) figure.parts[0] = uncovered(figure.parts[0]!, hidden)
  if (lift) lifted(figure, lift)
  return { figure, wearParts }
}

/**
 * A person as a figure, by their `look`: the same text and model always give the same one. A puppet needs no model, and
 * one that is handed in changes nothing; for everybody else it throws without one. `needsModel(person)` tells before.
 */
export function buildFigure(person: Person, model?: Model, options?: BuildOptions): Figure {
  const program = programOf(person)
  if (program)
    throw new Error(
      `${person.name ?? 'This person'} is drawn by a program, ${program.from}, which formfolk does not run: read that ` +
        `file and run it in a sandbox of your own, then await runProgram(program, person) makes the figure (docs/figures.md). ` +
        `programOf(person) tells before; look: puppet needs no program.`,
    )
  if (!needsModel(person)) return buildPuppet(person)
  if (!model)
    throw new Error(
      `${person.name ?? 'This person'} grows from the body file: hand in a model, buildFigure(person, await ` +
        `readModel(bytes of formfolk/body.bin)), or write look: puppet, which needs none. needsModel(person) tells before.`,
    )
  return buildFigureTracked(person, model, options).figure
}
