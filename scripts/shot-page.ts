// The page that scripts/shot.ts opens in a browser without a screen: it draws people and hands back one picture.
import {
  Box3,
  BoxGeometry,
  Color,
  Group,
  DirectionalLight,
  GridHelper,
  DoubleSide,
  FrontSide,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLRenderer,
} from 'three'
import {
  buildDraft,
  buildFigure,
  type CustomWearMap,
  type Draft,
  PUPPET,
  type Figure,
  needsModel,
  type Part,
  type Person,
  type Pose,
  posed,
  type PoseName,
  POSES,
  readModel,
  SHAPES,
} from '../src/index.js'
import { checkMotion, createActor, type HandShape, type Order, shapeHand, tell } from '../src/act/index.js'
import { type FigureObject, figureObject, type FigureObjectOptions, placeThing } from '../src/three/index.js'

export type Shading = NonNullable<FigureObjectOptions['shading']>

/** One person as one row of the sheet. */
export interface Take {
  person: Person
  /** The figure as data, in place of what the person's text would grow. */
  draft?: Draft
  /** Pre-resolved custom `.wear.ts` pieces, keyed by `from` path. */
  customWear?: CustomWearMap
  pose: string
  shapes: Record<string, number>
  shading: Shading
  label: string
  /** What they were told, from second 0 on, and the second to show them at: instead of the pose. */
  orders?: Order[]
  at?: number
  /** Both hands in this shape. */
  hand?: HandShape
}

/** A plain box: its size and where its middle is, in metres. */
export interface Block {
  size: [number, number, number]
  at?: [number, number, number]
}

export interface Job {
  takes: Take[]
  views: string[]
  width: number
  height: number
  background: string
  labels: boolean
  /** Prints what `checkMotion` finds in what they were told. */
  check?: boolean
  /** People side by side and views below each other, instead of a row for each person. */
  across: boolean
  /** With `across`: so many people in a row, the next ones below; without, all in one row. */
  wrap?: number
  /** Height of a block where they sit down from the place they start at. */
  seat?: number
  /** So many squares across each picture, numbered: the same in every one, to compare what fills which. */
  grid?: number
  /** A picture to compare with is served at `/under`; this much of it shows over each view, 0 to 1. */
  under?: number
  /** Things they take, by name: boxes around the thing's zero point. */
  things: Record<string, Block | Block[]>
  /** Boxes that stand in the room. */
  blocks: Block[]
}

/** From where a view looks: degrees around the person (0 the front, 90 their left), and what it frames. */
const VIEWS: Record<string, { turn: number; frame: 'body' | 'face' | 'bust' | 'hand' | 'feet'; up?: number }> = {
  front: { turn: 0, frame: 'body' },
  side: { turn: 90, frame: 'body' },
  back: { turn: 180, frame: 'body' },
  'three-quarter': { turn: 35, frame: 'body' },
  above: { turn: 30, frame: 'body', up: 35 },
  face: { turn: 0, frame: 'face' },
  'face-side': { turn: 90, frame: 'face' },
  'face-three-quarter': { turn: 35, frame: 'face' },
  'face-back': { turn: 180, frame: 'face' },
  'face-above': { turn: 20, frame: 'face', up: 40 },
  bust: { turn: 15, frame: 'bust' },
  hand: { turn: 60, frame: 'hand' },
  'hand-front': { turn: 0, frame: 'hand' },
  'hand-side': { turn: 90, frame: 'hand' },
  'hand-back': { turn: 180, frame: 'hand' },
  'hand-above': { turn: 60, frame: 'hand', up: 60 },
  feet: { turn: 30, frame: 'feet', up: 25 },
}

/** The skin alone frames people of the body model; a puppet has its feet and trunk in other parts. */
const framing = (figure: Figure): Part[] => (figure.model === PUPPET ? figure.parts : [figure.parts[0]!])

function boxOf(figure: Figure, pose: Pose, frame: string): Box3 {
  const box = new Box3()
  const joints = figure.skeleton.joints
  const p = new Vector3()
  const skinning = figure.skeleton.skinning
  for (const part of framing(figure)) {
    const at = posed(figure, part, pose)
    const hangsOn = (v: number, test: (name: string) => boolean) =>
      test(joints[skinning[part.joints[v * 4]!]!.follows]!.name)
    for (let v = 0; v < at.length / 3; v++) {
      if (frame === 'face' && !hangsOn(v, (name) => name === 'head')) continue
      if (
        frame === 'bust' &&
        !hangsOn(v, (name) => ['head', 'neck', 'spine_3', 'left_shoulder', 'right_shoulder'].includes(name))
      )
        continue
      if (frame === 'hand' && !hangsOn(v, (name) => name.startsWith('left_hand'))) continue
      if (frame === 'feet' && !hangsOn(v, (name) => name.includes('foot') || name.includes('toe'))) continue
      box.expandByPoint(p.set(at[v * 3]!, at[v * 3 + 1]!, at[v * 3 + 2]!))
    }
  }
  return box
}

const wood = new MeshStandardMaterial({ color: 0xb99b78, roughness: 0.8 })
/** A block under who sits down behind the place they start at: the hips go back by 0.88 of a thigh, the knees are off it. */
function seatFor({ skeleton: { joints } }: Figure, height: number): Mesh<BoxGeometry> {
  const at = (name: string) => new Vector3(...joints.find((joint) => joint.name === name)!.rest)
  const thigh = at('left_leg').distanceTo(at('left_knee'))
  const [front, back] = [-0.88 * thigh + 0.6 * thigh, -0.88 * thigh - 0.22]
  const seat = new Mesh(new BoxGeometry(0.5, height, front - back), wood)
  seat.position.set(0, height / 2, (front + back) / 2)
  seat.castShadow = seat.receiveShadow = true
  return seat
}

/** A picture to compare with, loaded once. */
async function pictureOf(job: Job): Promise<HTMLImageElement | undefined> {
  if (job.under === undefined) return undefined
  const picture = new Image()
  picture.src = '/under'
  await picture.decode()
  return picture
}

/** Lays a picture into a cell of the sheet, whole and in the middle. */
function lay(pen: CanvasRenderingContext2D, picture: HTMLImageElement, x: number, y: number, job: Job): void {
  const fit = Math.min(job.width / picture.width, job.height / picture.height)
  const [w, h] = [picture.width * fit, picture.height * fit]
  pen.drawImage(picture, x + (job.width - w) / 2, y + (job.height - h) / 2, w, h)
}

/** Squares over a cell, counted from its upper left corner: columns along the top, rows down the left. */
function squares(pen: CanvasRenderingContext2D, x: number, y: number, job: Job): void {
  const side = job.width / job.grid!
  pen.save()
  pen.beginPath()
  pen.rect(x, y, job.width, job.height)
  pen.clip()
  pen.strokeStyle = 'rgba(40, 110, 220, 0.55)'
  pen.fillStyle = 'rgba(20, 70, 170, 0.9)'
  pen.lineWidth = 1
  pen.font = `${Math.max(9, Math.min(12, side * 0.3))}px sans-serif`
  for (let n = 0; n * side <= job.width; n++) {
    pen.strokeRect(x + n * side + 0.5, y, 0, job.height)
    pen.fillText(String(n), x + n * side + 3, y + 11)
  }
  for (let n = 0; n * side <= job.height; n++) {
    pen.strokeRect(x, y + n * side + 0.5, job.width, 0)
    if (n > 0) pen.fillText(String(n), x + 3, y + n * side + 11)
  }
  pen.restore()
}

const painted = new MeshStandardMaterial({ color: 0xc8553d, roughness: 0.6 })
function boxes(blocks: Block | Block[], material: MeshStandardMaterial): Group {
  const group = new Group()
  for (const { size, at } of Array.isArray(blocks) ? blocks : [blocks]) {
    const box = new Mesh(new BoxGeometry(...size), material)
    if (at) box.position.set(...at)
    box.castShadow = box.receiveShadow = true
    group.add(box)
  }
  return group
}

async function draw(job: Job): Promise<string> {
  const under = await pictureOf(job)
  const model = job.takes.some(({ person, draft }) => !draft && needsModel(person))
    ? await readModel(new Uint8Array(await (await fetch('/body.bin')).arrayBuffer()))
    : undefined
  const renderer = new WebGLRenderer({ antialias: false, preserveDrawingBuffer: true })
  renderer.setPixelRatio(2)
  renderer.setSize(job.width, job.height)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  const scene = new Scene()
  scene.background = new Color(job.background)
  // Lamps only: mirrored surroundings would take a software renderer seconds to prepare.
  scene.add(new HemisphereLight(0xffffff, 0xb5aea6, 1.55))
  const fill = new DirectionalLight(0xe8f0ff, 0.7)
  scene.add(fill, fill.target)
  const key = new DirectionalLight(0xfff1e2, 1.9)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.bias = -0.0012
  key.shadow.normalBias = 0.03
  key.shadow.radius = 5
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 2.4, bottom: -0.4, near: 0.5, far: 12 })
  scene.add(key, key.target)
  const floor = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ opacity: 0.22 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)

  scene.add(boxes(job.blocks, wood))

  const sheet = document.createElement('canvas')
  const label = job.labels ? 22 : 0
  const wrap = Math.min(job.wrap ?? job.takes.length, job.takes.length)
  const columns = job.across ? wrap : job.views.length
  const rows = job.across ? job.views.length : job.takes.length
  // Across, a band is one row of people with their views below each other and their labels under them.
  const band = job.height * rows + label
  sheet.width = job.width * columns
  sheet.height = job.across ? band * Math.ceil(job.takes.length / wrap) : (job.height + label) * rows
  const corner = (person: number, view: number): [number, number] =>
    job.across
      ? [(person % wrap) * job.width, Math.floor(person / wrap) * band + view * job.height]
      : [view * job.width, person * (job.height + label)]
  const pen = sheet.getContext('2d')!
  pen.imageSmoothingQuality = 'high'
  pen.fillStyle = job.background
  pen.fillRect(0, 0, sheet.width, sheet.height)
  const camera = new PerspectiveCamera(24, job.width / job.height, 0.05, 60)
  const notes: string[] = []
  // One material for each kind of surface, kept for all people: a new one would be compiled again.
  const materials = new Map<string, MeshStandardMaterial>()
  const material = (part: Part, shading: Shading) => {
    if (shading === 'toon') return undefined
    const key = `${part.material.roughness}:${part.material.doubleSided ?? false}:${shading}`
    if (!materials.has(key)) {
      materials.set(
        key,
        new MeshStandardMaterial({
          vertexColors: true,
          roughness: part.material.roughness,
          flatShading: shading === 'flat',
          side: part.material.doubleSided ? DoubleSide : FrontSide,
        }),
      )
    }
    return materials.get(key)!
  }

  // All people first: whole bodies are drawn at one scale, so a sheet shows who is taller.
  const said: string[] = []
  const cast = job.takes.map(({ person, draft, customWear, pose: poseName, shapes, shading, orders, at, hand }) => {
    const started = performance.now()
    const figure = draft
      ? buildDraft(draft, person)
      : buildFigure(person, model, customWear ? { wear: customWear } : undefined)
    const built = performance.now() - started
    const make = POSES[poseName as PoseName]
    if (!make) throw new Error(`There is no pose "${poseName}". There are: ${Object.keys(POSES).join(', ')}`)
    let pose = make(figure)
    const things: Group[] = []
    if (orders) {
      const actor = createActor(figure)
      for (const order of orders) said.push(tell(actor, order, 0).text)
      if (job.check) {
        const { findings, measured } = checkMotion(actor)
        said.push(measured, ...(findings.length ? findings.map(({ message }) => `- ${message}`) : ['Nothing found.']))
      }
      pose = actor.poseAt(at ?? 0)
      for (const [name, blocks] of Object.entries(job.things)) {
        const thing = boxes(blocks, painted)
        placeThing(thing, name, actor, at ?? 0)
        things.push(thing)
      }
    }
    if (hand) for (const side of ['left', 'right'] as const) shapeHand(figure, pose, side, hand)
    for (const [name, amount] of Object.entries(shapes)) {
      const at = SHAPES.indexOf(name as (typeof SHAPES)[number])
      if (at < 0) throw new Error(`There is no face shape "${name}". There are: ${SHAPES.join(', ')}`)
      pose.shapes[at] = amount
    }
    return { figure, pose, built, shading, things, body: boxOf(figure, pose, 'body') }
  })
  // People who move stand on a floor with lines half a metre apart: a foot that slides shows against them.
  let grid: GridHelper | undefined
  if (job.takes.some(({ orders }) => orders)) {
    grid = new GridHelper(40, 80, 0x9a968f, 0xc9c5bd)
    grid.position.y = 0.002
    scene.add(grid)
    console.log([...new Set(said)].join('\n'))
  }
  const tallest = Math.max(...cast.map(({ body }) => body.max.y))
  const widest = Math.max(...cast.map(({ body }) => Math.max(body.max.x - body.min.x, body.max.z - body.min.z)))

  let last: FigureObject | undefined
  cast.forEach(({ figure, pose, built, shading, things, body }, row) => {
    const thing = figureObject(figure, { shading, material: (part) => material(part, shading) })
    thing.applyPose(pose)
    scene.add(thing.object, ...things)
    const seat = job.seat && seatFor(figure, job.seat)
    if (seat) scene.add(seat)
    job.views.forEach((name, column) => {
      const [x, y] = corner(row, column)
      // The picture to compare with has a view of its own: itself, alone.
      if (name === 'picture') {
        if (!under) throw new Error('The view "picture" shows the picture given with --under: there is none.')
        lay(pen, under, x, y, job)
        if (job.grid) squares(pen, x, y, job)
        return
      }
      const view = VIEWS[name]
      if (!view) {
        throw new Error(`There is no view "${name}". There are: ${Object.keys(VIEWS).join(', ')}, picture`)
      }
      const box = view.frame === 'body' ? body.clone() : boxOf(figure, pose, view.frame)
      const centre = box.getCenter(new Vector3())
      const size = box.getSize(new Vector3())
      if (view.frame === 'body') {
        centre.y = tallest / 2
        size.set(widest, tallest, widest)
      }
      const tall =
        Math.max(size.y, (Math.max(size.x, size.z) * job.height) / job.width) * (view.frame === 'body' ? 1.12 : 1.3)
      const distance = tall / 2 / Math.tan((camera.fov * Math.PI) / 360)
      const turn = (view.turn * Math.PI) / 180
      const up = ((view.up ?? (view.frame === 'body' ? 4 : 0)) * Math.PI) / 180
      camera.position.set(
        centre.x + distance * Math.sin(turn) * Math.cos(up),
        centre.y + distance * Math.sin(up),
        centre.z + distance * Math.cos(turn) * Math.cos(up),
      )
      camera.lookAt(centre)
      // The floor goes along with who runs far, by whole metres, so that its lines stay where they are.
      for (const under of grid ? [floor, grid] : [])
        under.position.set(Math.round(centre.x), under.position.y, Math.round(centre.z))
      // The lamp stands to the upper left of the camera, so every view is lit alike.
      const side = new Vector3(Math.cos(turn), 0, -Math.sin(turn))
      key.position
        .copy(centre)
        .addScaledVector(side, -2)
        .add(new Vector3(2.6 * Math.sin(turn), 3.2, 2.6 * Math.cos(turn)))
      key.target.position.copy(centre)
      key.target.updateMatrixWorld()
      fill.position
        .copy(centre)
        .addScaledVector(side, 3)
        .add(new Vector3(2 * Math.sin(turn), 0.6, 2 * Math.cos(turn)))
      fill.target.position.copy(centre)
      fill.target.updateMatrixWorld()
      renderer.render(scene, camera)
      pen.drawImage(renderer.domElement, x, y, job.width, job.height)
      if (under && job.under) {
        pen.globalAlpha = job.under
        lay(pen, under, x, y, job)
        pen.globalAlpha = 1
      }
      if (job.grid) squares(pen, x, y, job)
    })
    if (label) {
      pen.fillStyle = '#333'
      pen.font = '14px sans-serif'
      const [x, y] = corner(row, job.across ? rows : 0)
      pen.fillText(
        job.takes[row]!.label,
        x + 8,
        y + (job.across ? 0 : job.height) + 16,
        job.across ? job.width - 12 : undefined,
      )
    }
    notes.push(`${row}: built in ${built.toFixed(0)} ms`)
    scene.remove(thing.object, ...things)
    if (seat) {
      scene.remove(seat)
      seat.geometry.dispose()
    }
    // Freed when the next one is drawn: the shaders they share are not compiled again then.
    last?.dispose()
    last = thing
  })
  last?.dispose()
  console.log(notes.join('; '))
  return sheet.toDataURL('image/png')
}

Object.assign(window, { draw })
