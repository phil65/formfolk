import {
  Box3,
  Color,
  DirectionalLight,
  GridHelper,
  type Group,
  HemisphereLight,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import {
  type Actor,
  createActor,
  FEELING_NAMES,
  GESTURE_NAMES,
  type Order,
  ordersGuide,
  tell,
  type Where,
} from '../src/act/index.js'
import {
  buildFigure,
  describeFigure,
  type Figure,
  grownOf,
  jointsOf,
  judge,
  needsModel,
  type Person,
  type Pose,
  posed,
  POSES,
  PUPPET,
  type Problem,
  readModel,
  type Vec3,
} from '../src/index.js'
import { type FigureObject, figureObject, type FigureObjectOptions, placeThing } from '../src/three/index.js'
import { dispose, KINDS, PLACES } from './things.js'

export type Shading = NonNullable<FigureObjectOptions['shading']>

/** What the page's controls show of the person: what they do that stays. */
export interface Doing {
  pose: string
  feeling: string
  looks: string
  sitting: boolean
  paused: boolean
  /** Whether they have a thing of the page in the hand, or are on their way to it. */
  holding: boolean
}

/** The person in 3D, as the page uses it. */
export interface View {
  views: readonly string[]
  poses: readonly string[]
  feelings: readonly string[]
  /** What they can look at on the page. */
  looks: readonly string[]
  /** What the buttons let them do. */
  acts: readonly string[]
  /** What there is to take, and what it stands on. */
  things: readonly string[]
  places: readonly string[]
  /** How orders are written, for an agent. */
  guide: string
  /** What the body model says about a text without errors: measures no body has. */
  judge(person: Person): Problem[]
  /** Grows the person and shows them; answers what grew, as text. */
  show(person: Person): string
  /** What the body ended up with for a field that the text leaves out. */
  grown(path: readonly (string | number)[]): number | undefined
  /** Moves the camera. */
  look(view: string): void
  /** A PNG data URL of a view, now or at a second of the person's clock, without moving the camera on the page. */
  picture(view: string, at?: number): Promise<string>
  /** The second of the person's clock. */
  now(): number
  /** Gives orders (docs/internals.md, "Acting") at the clock's second; answers what they will do and until when. */
  tell(orders: readonly unknown[]): string
  /** One of `acts`, as a button does it. */
  act(name: string): string
  /** Puts a thing before them and has them go and take it; while they have one, they put it back where it was. */
  fetch(kind: string, place: string, hand: 'left' | 'right'): string
  /** Whether something can be taken now: not while they still put the last thing back. */
  free(): boolean
  doing(): Doing
  /** Called when what `doing` answers has changed. */
  changed?: () => void
  pause(on: boolean): void
  /** How fast the person's clock goes, 1 as in life. */
  speed(share: number): void
  shading(kind: Shading): void
  turn(on: boolean): void
}

type Frame = 'body' | 'bust' | 'face' | 'hand'

/** From where a view looks: degrees around the person (0 the front, 90 their left) and upwards, and what it frames. */
const VIEWS: Record<string, { turn: number; up: number; frame: Frame }> = {
  front: { turn: 0, up: 4, frame: 'body' },
  'three-quarter': { turn: 35, up: 6, frame: 'body' },
  side: { turn: 90, up: 4, frame: 'body' },
  back: { turn: 180, up: 4, frame: 'body' },
  bust: { turn: 15, up: 0, frame: 'bust' },
  face: { turn: 0, up: 0, frame: 'face' },
  'face-side': { turn: 90, up: 0, frame: 'face' },
  // The hand that has something, else the right one, from its own side.
  hand: { turn: 65, up: 12, frame: 'hand' },
}

const BUST = ['head', 'neck', 'spine_3', 'left_shoulder', 'right_shoulder']
const POSE_NAMES = ['stand', ...Object.keys(POSES).filter((name) => name !== 'stand')]
const FEELINGS = ['calm', ...FEELING_NAMES]
const LOOKS = ['nothing', 'the camera', 'the pointer']
const ACTS = ['walk', 'circle', 'jog', 'run', 'sprint', 'turn', 'sit', ...GESTURE_NAMES, 'point', 'say']
const GUIDE = `${ordersGuide()}
On this page also: { look: "camera" } and { look: "pointer" }. Seconds are those of the page's clock, which runs on.`
const SAID = ['Good morning! How are you today?', 'Hello there, nice to see you.', 'Well, I am not so sure about that.']
/** Pixels of a picture for the agent, each way. */
const PICTURE = 768

/** Room around what a view frames, as a share of it: around a hand for what is in it. */
const ROOM = { body: 1.18, bust: 1.35, face: 1.35, hand: 2.2 }
/** Metres they go to a thing. */
const APPROACH = 1

/** The box around the whole body, or around what hangs on the head, the shoulders or a hand. */
function boxOf(figure: Figure, pose: Pose, frame: Frame, side: 'left' | 'right'): Box3 {
  const { joints, skinning } = figure.skeleton
  const box = new Box3()
  const point = new Vector3()
  // The skin frames a natural person; a puppet has its trunk, feet and hair in other parts.
  for (const part of figure.model === PUPPET ? figure.parts : figure.parts.slice(0, 1)) {
    const at = posed(figure, part, pose)
    for (let v = 0; v < at.length / 3; v++) {
      const name = joints[skinning[part.joints[v * 4]!]!.follows]!.name
      if (frame === 'face' && name !== 'head') continue
      if (frame === 'bust' && !BUST.includes(name)) continue
      if (frame === 'hand' && !name.startsWith(`${side}_hand`)) continue
      box.expandByPoint(point.set(at[v * 3]!, at[v * 3 + 1]!, at[v * 3 + 2]!))
    }
  }
  return box
}

/** The view on a canvas. Nothing where the page has no body model or the browser no WebGL. */
export async function createView(canvas: HTMLCanvasElement): Promise<View | undefined> {
  const answer = await fetch('body.bin')
  if (!answer.ok) return undefined
  const model = await readModel(new Uint8Array(await answer.arrayBuffer()))
  const judged = judge(model)

  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true })
  } catch {
    return undefined
  }
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap

  const scene = new Scene()
  const host = canvas.parentElement!
  const paint = () => {
    scene.background = new Color(getComputedStyle(host).backgroundColor)
    dirty = true
  }
  scene.add(new HemisphereLight(0xffffff, 0xb5aea6, 1.55))
  const fill = new DirectionalLight(0xe8f0ff, 0.7)
  const key = new DirectionalLight(0xfff1e2, 1.9)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.bias = -0.0012
  key.shadow.normalBias = 0.03
  key.shadow.radius = 5
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 2.4, bottom: -0.4, near: 0.5, far: 12 })
  scene.add(fill, fill.target, key, key.target)
  const floor = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ opacity: 0.22 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)

  const camera = new PerspectiveCamera(24, 1, 0.05, 60)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.minDistance = 0.3
  controls.maxDistance = 20
  controls.autoRotateSpeed = 3

  const grid = new GridHelper(40, 80, 0x8c8880, 0x8c8880)
  grid.position.y = 0.002
  Object.assign(grid.material, { transparent: true, opacity: 0.22 })
  scene.add(grid)

  let dirty = true
  let figure: Figure | undefined
  let thing: FigureObject | undefined
  let actor: Actor | undefined
  let pose: Pose | undefined
  let grew: ReturnType<typeof grownOf> | undefined
  let shading: Shading = 'smooth'
  /** The body with fewer vertices, for faceted shading: loaded the first time it is asked for. */
  let coarse: Awaited<ReturnType<typeof readModel>> | undefined
  let shown: Person | undefined
  let viewName = 'front'
  /** Whether the camera is still where a view put it: then it follows a person who grows. */
  let framed = true
  /** The person's clock in seconds, and when the browser last drew. */
  let clock = 0
  let drawn = performance.now()
  /** Where the person stood when the camera last followed them. */
  let stood: Vec3 = [0, 0, 0]
  let sayings = 0
  let speed = 1
  /** The thing of the page, what it stands on, and where they stand to take it. */
  let fetched: { name: string; thing: Group; base?: Group; at: Vec3; stand: Vec3; facing: number } | undefined
  let fetches = 0
  let side: 'left' | 'right' = 'right'
  /**
   * Every order so far with its second: an actor is nothing but its orders, so a new body can take them all again. One that
   * waits for others is a function: a new body may be there later.
   */
  const told: [given: unknown, at: number][] = []
  const doing: Doing = {
    pose: 'stand',
    feeling: 'calm',
    looks: 'nothing',
    sitting: false,
    paused: false,
    holding: false,
  }
  const pointer = new Vector3(0, 1.5, 3)
  const targets: Record<string, Exclude<Where, Vec3>> = {
    camera: () => [camera.position.x, camera.position.y, camera.position.z],
    pointer: () => [pointer.x, pointer.y, pointer.z],
  }

  /** The lamps stand to the upper left of whoever looks, so every side of the person is lit alike. */
  function lamps(from: Vector3, centre: Vector3): void {
    const turn = Math.atan2(from.x - centre.x, from.z - centre.z)
    const side = new Vector3(Math.cos(turn), 0, -Math.sin(turn))
    key.position
      .copy(centre)
      .addScaledVector(side, -2)
      .add(new Vector3(2.6 * Math.sin(turn), 3.2, 2.6 * Math.cos(turn)))
    key.target.position.copy(centre)
    fill.position
      .copy(centre)
      .addScaledVector(side, 3)
      .add(new Vector3(2 * Math.sin(turn), 0.6, 2 * Math.cos(turn)))
    fill.target.position.copy(centre)
    key.target.updateMatrixWorld()
    fill.target.updateMatrixWorld()
  }

  /**
   * Where a camera of this shape stands for a view, and what it looks at. Views are the person's own sides:
   * "front" is before their chest wherever they have turned to. `room` is the share of the height that is free.
   */
  function standpoint(
    name: string,
    aspect: number,
    at = clock,
    room = 1,
  ): { from: Vector3; centre: Vector3 } | undefined {
    const view = VIEWS[name]
    if (!view || !figure || !pose || !actor) return undefined
    const box = boxOf(figure, pose, view.frame, side)
    const centre = box.getCenter(new Vector3())
    const size = box.getSize(new Vector3())
    const tall = (Math.max(size.y, Math.max(size.x, size.z) / aspect) * ROOM[view.frame]) / room
    const distance = tall / 2 / Math.tan((camera.fov * Math.PI) / 360)
    const around = view.frame === 'hand' && side === 'right' ? -view.turn : view.turn
    const turn = ((around + actor.placeAt(at).facing) * Math.PI) / 180
    const up = (view.up * Math.PI) / 180
    const from = new Vector3(
      centre.x + distance * Math.sin(turn) * Math.cos(up),
      centre.y + distance * Math.sin(up),
      centre.z + distance * Math.cos(turn) * Math.cos(up),
    )
    return { from, centre }
  }

  /** The part of the canvas that the sliders leave free, as a share of its width. */
  const free = () => 1 - (document.getElementById('sliders')?.offsetWidth ?? 0) / Math.max(canvas.clientWidth, 1)
  /** The part of its height that the bar at the bottom leaves free. */
  const above = () =>
    1 - (document.querySelector<HTMLElement>('.bar.bottom')?.offsetHeight ?? 0) / Math.max(canvas.clientHeight, 1)

  /** What the camera goes along with: the person, or the hand when that is what is looked at. */
  function followed(): Vec3 {
    if (!actor || !figure || !pose) return stood
    if (VIEWS[viewName]!.frame !== 'hand') return actor.placeAt(clock).at
    const j = figure.skeleton.joints.findIndex(({ name }) => name === `${side}_hand_middle_1`) * 3
    const at = jointsOf(figure, pose)
    return [at[j]!, at[j + 1]!, at[j + 2]!]
  }

  /** Puts the thing where it is at a second: where it stands, or in the hand. */
  function place(t: number): void {
    if (!actor || !fetched) return
    const { name, thing, at, facing } = fetched
    if (actor.things.includes(name)) return placeThing(thing, name, actor, t)
    // A new body may not get to it: then it stays where it stands.
    thing.position.set(...at)
    thing.rotation.set(0, (facing * Math.PI) / 180, 0)
  }

  function look(name: string): void {
    const to = standpoint(name, (camera.aspect * free()) / above(), clock, above())
    if (!to) return
    viewName = name
    camera.position.copy(to.from)
    controls.target.copy(to.centre)
    controls.update()
    stood = followed()
    framed = true
    dirty = true
  }

  function fit(): void {
    const { clientWidth: width, clientHeight: height } = canvas
    if (!width || !height) return
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    // The person stands in the middle of what the sliders leave free, not behind them.
    const covered = width * (1 - free())
    const below = height * (1 - above())
    if (covered || below) camera.setViewOffset(width, height, covered / 2, below / 2, width, height)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
    if (framed) look(viewName)
    dirty = true
  }

  /** One order at a second, with what only the page knows: the camera and the pointer as things to look at. */
  function order(asked: unknown, at: number): string {
    if (!actor) return 'There is nobody yet.'
    const given = typeof asked === 'function' ? asked(Math.max(at, actor.busyUntil)) : asked
    const name = given && typeof given === 'object' ? Object.keys(given)[0] : undefined
    const fields = name ? (given as Record<string, unknown>)[name] : undefined
    const inner =
      fields && typeof fields === 'object' && !Array.isArray(fields) ? (fields as Record<string, unknown>) : {}
    const said = typeof fields === 'string' ? fields : inner.name
    if (name === 'look') {
      const to = typeof fields === 'string' ? fields : inner.to
      if (typeof to === 'string') {
        const where = targets[to.replace(/^the /, '')]
        if (!where)
          throw new Error(
            `look: there is no "${to}" to look at here, only "camera" and "pointer"; or write a place [x, y, z]`,
          )
        actor.look(where, { at: typeof inner.at === 'number' ? inner.at : at })
        doing.looks = `the ${to.replace(/^the /, '')}`
        return `They look at the ${to.replace(/^the /, '')} from now on.`
      }
    }
    // On the page one feeling and one pose at a time: the one before fades when the new one comes. Only for an order
    // that will be taken: a wrong name must not end what they do now.
    const from = typeof inner.at === 'number' ? inner.at : at
    const feels = name === 'feel' && typeof said === 'string' && (FEELING_NAMES as readonly string[]).includes(said)
    if (feels && said !== 'calm' && inner.until === undefined) actor.calm({ at: from })
    if (name === 'pose' && typeof said === 'string' && (said === 'stand' || said in POSES)) {
      actor.pose(null, { at: from })
    }
    const answer = tell(actor, (name === 'pose' && said === 'stand' ? { pose: 'none' } : given) as Order, at)
    if (name === 'look') doing.looks = fields === null || inner.to === null ? 'nothing' : 'a place'
    if (name === 'feel' && typeof said === 'string' && inner.until === undefined) doing.feeling = said
    if (name === 'pose' && typeof said === 'string' && inner.until === undefined)
      doing.pose = said === 'none' ? 'stand' : said
    if (name === 'sit') doing.sitting = inner.until === undefined
    if (name === 'stand') doing.sitting = false
    return answer.text
  }

  /** Somebody new takes every order again: they go on with what the one before was doing, on their own legs. */
  function recast(): void {
    if (!figure) return
    actor = createActor(figure)
    Object.assign(doing, { pose: 'stand', feeling: 'calm', looks: 'nothing', sitting: false })
    for (const [given, at] of told) {
      try {
        order(given, at)
      } catch {
        // What does not fit the new body is dropped.
      }
    }
  }

  function repose(): void {
    if (!actor || !thing) return
    pose = actor.poseAt(clock)
    thing.applyPose(pose)
    place(clock)
    dirty = true
  }

  function regrow(): void {
    if (!figure) return
    if (thing) {
      scene.remove(thing.object)
      thing.dispose()
    }
    thing = figureObject(figure, { shading })
    scene.add(thing.object)
    repose()
  }

  function draw(): void {
    lamps(camera.position, controls.target)
    renderer.render(scene, camera)
    dirty = false
  }

  controls.addEventListener('change', () => {
    dirty = true
  })
  controls.addEventListener('start', () => {
    framed = false
  })
  new ResizeObserver(fit).observe(canvas)
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint)
  paint()
  fit()
  canvas.addEventListener('pointermove', (event) => {
    // The pointer as a place: on the ray from the camera, as far away as the person.
    const box = canvas.getBoundingClientRect()
    const ray = new Vector3(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      1 - ((event.clientY - box.top) / box.height) * 2,
      0.5,
    )
      .unproject(camera)
      .sub(camera.position)
      .normalize()
    pointer.copy(camera.position).addScaledVector(ray, camera.position.distanceTo(controls.target))
  })
  const tick = () => {
    requestAnimationFrame(tick)
    const time = performance.now()
    // A tab that was away does not jump: at most a quarter of a second a frame.
    if (!doing.paused) clock += speed * Math.min(0.25, (time - drawn) / 1000)
    drawn = time
    if (actor && thing && !doing.paused) {
      repose()
      // The camera goes with them, wherever it was turned to.
      const here = followed()
      const step = new Vector3(here[0] - stood[0], here[1] - stood[1], here[2] - stood[2])
      camera.position.add(step)
      controls.target.add(step)
      stood = here
    }
    controls.update()
    if (dirty) draw()
  }
  tick()

  const view: View = {
    views: Object.keys(VIEWS),
    poses: POSE_NAMES,
    feelings: FEELINGS,
    looks: LOOKS,
    acts: ACTS,
    things: Object.keys(KINDS),
    places: Object.keys(PLACES),
    guide: GUIDE,
    judge: judged,
    show(person) {
      shown = person
      figure = buildFigure(person, shading === 'flat' && coarse ? coarse : model)
      grew = needsModel(person) ? grownOf(model, person) : undefined
      recast()
      regrow()
      if (framed) look(viewName)
      return describeFigure(figure)
    },
    grown(path) {
      const [group, name] = path
      if (typeof name !== 'string') return undefined
      // A puppet has its height from the text; the rest of its body is no measure that could be written there.
      if (figure?.model === PUPPET && group === 'body') return name === 'height' ? figure.measures.height : NaN
      if (!grew) return undefined
      if (group === 'body') return (grew.body as Record<string, number>)[name]
      if (group === 'face') return (grew.face as Record<string, number>)[name]
      return undefined
    },
    look,
    async picture(name, at) {
      if (!actor || !thing) throw new Error('there is nobody to take a picture of yet')
      if (!(name in VIEWS)) throw new Error(`there is no view "${name}". There are: ${Object.keys(VIEWS).join(', ')}`)
      const now = pose
      const size = renderer.getSize(new Vector2())
      const ratio = renderer.getPixelRatio()
      try {
        // At another second: as they will be then, and back.
        if (at !== undefined) {
          pose = actor.poseAt(at)
          thing.applyPose(pose)
          place(at)
        }
        const shot = new PerspectiveCamera(camera.fov, 1, camera.near, camera.far)
        const to = standpoint(name, 1, at ?? clock)
        if (!to) throw new Error('there is nobody to take a picture of yet')
        shot.position.copy(to.from)
        shot.lookAt(to.centre)
        renderer.setPixelRatio(1)
        renderer.setSize(PICTURE, PICTURE, false)
        lamps(shot.position, to.centre)
        renderer.render(scene, shot)
        // Read before the browser shows the canvas again.
        return canvas.toDataURL('image/png')
      } finally {
        // Whatever happened, the page's own picture is drawn back.
        renderer.setPixelRatio(ratio)
        renderer.setSize(size.x, size.y, false)
        if (at !== undefined && now) {
          pose = now
          thing.applyPose(pose)
          place(clock)
        }
        draw()
      }
    },
    now: () => clock,
    tell(orders) {
      const answers = orders.map((given) => {
        try {
          const answer = order(given, clock)
          told.push([given, clock])
          return answer
        } catch (error) {
          return `Not done: ${error instanceof Error ? error.message : String(error)}`
        }
      })
      view.changed?.()
      return [...answers, `It is ${clock.toFixed(1)} s on the page's clock.`].join('\n')
    },
    act(name) {
      if (!actor) return 'There is nobody yet.'
      const orders: unknown[] = []
      const legs = ['walk', 'circle', 'jog', 'run', 'sprint', 'turn'].includes(name)
      if (doing.sitting && (legs || name === 'sit')) orders.push({ stand: {} })
      // Where they will be when all they were told is done, and where they will face.
      const { at: here, facing } = actor.placeAt(Number.MAX_VALUE)
      const turned = (degrees: number, metres: number): Vec3 => {
        const angle = ((facing + degrees) * Math.PI) / 180
        return [here[0] + Math.sin(angle) * metres, 0, here[2] + Math.cos(angle) * metres]
      }
      if (name === 'walk' || name === 'jog' || name === 'run' || name === 'sprint') {
        // Far enough to get up to speed and to stop again, and still on the floor.
        const metres = { walk: 3, jog: 6, run: 12, sprint: 18 }[name]
        orders.push({ go: { to: turned(0, metres), gait: name } }, { go: { to: here, gait: name, facing } })
      } else if (name === 'circle') {
        // Round to their left, a circle of 1.2 m.
        const centre = turned(90, 1.2)
        const round = (degrees: number): Vec3 => {
          const angle = ((facing - 90 + degrees) * Math.PI) / 180
          return [centre[0] + Math.sin(angle) * 1.2, 0, centre[2] + Math.cos(angle) * 1.2]
        }
        orders.push({ go: { to: here, via: [round(90), round(180), round(270)], facing } })
      } else if (name === 'turn') orders.push({ turn: facing + 90 })
      else if (name === 'sit') {
        if (!doing.sitting) orders.push({ sit: {} })
      } else if (name === 'point') orders.push({ point: [camera.position.x, camera.position.y, camera.position.z] })
      else if (name === 'say') orders.push({ say: SAID[sayings++ % SAID.length] })
      else orders.push({ gesture: { name, until: name === 'wave' || name === 'clap' ? clock + 3.2 : undefined } })
      return view.tell(orders)
    },
    fetch(kind, from, hand) {
      if (!actor || !figure) return 'There is nobody yet.'
      const before: unknown[] = doing.sitting ? [{ stand: {} }] : []
      const { at: here, facing } = actor.placeAt(Number.MAX_VALUE)
      if (doing.holding && fetched) {
        const { name, at: to, stand, facing: faces } = fetched
        const away = Math.hypot(here[0] - stand[0], here[2] - stand[2]) > 0.05
        if (away) before.push({ go: { to: stand, facing: faces } })
        else if (Math.abs(facing - faces) > 1) before.push({ turn: faces })
        doing.holding = false
        return view.tell([...before, (at: number) => ({ put: { thing: name, to, at } })])
      }
      const [{ held, make }, { high, ahead, make: base }] = [KINDS[kind]!, PLACES[from]!]
      if (fetched) {
        // The one before is gone, and with it what they did with it.
        for (const one of [fetched.thing, fetched.base]) {
          if (!one) continue
          scene.remove(one)
          dispose(one)
        }
        const old = told.filter(([given]) => typeof given === 'function')
        for (const one of old) told.splice(told.indexOf(one), 1)
      }
      const tall = figure.measures.height
      const angle = (facing * Math.PI) / 180
      const beyond = (metres: number, aside: number): Vec3 => [
        here[0] + Math.sin(angle) * metres + Math.cos(angle) * aside,
        0,
        here[2] + Math.cos(angle) * metres - Math.sin(angle) * aside,
      ]
      const aside = (hand === 'left' ? 1 : -1) * (held.carry ? 0.17 : 0.1) * tall
      const [x, , z] = beyond(APPROACH + ahead * tall, aside)
      const at: Vec3 = [x, high(tall), z]
      const name = `${kind.replace(/^an? /, '').split(',')[0]!.split(' ')[0]!} ${++fetches}`
      const thing = make()
      const stands = base?.(at[1])
      if (stands) {
        // Its front edge is a hand's breadth before the thing.
        const deep = new Box3().setFromObject(stands).getSize(new Vector3()).z
        stands.position.set(...beyond(APPROACH + ahead * tall + deep / 2 - 0.1, 0))
        stands.rotation.y = angle
        scene.add(stands)
      }
      scene.add(thing)
      fetched = { name, thing, base: stands, at, stand: beyond(APPROACH, 0), facing }
      side = hand
      doing.holding = true
      const said = view.tell([
        ...before,
        { go: { to: fetched.stand, facing } },
        (soon: number) => ({ take: { thing: name, from: at, facing, hand, at: soon, ...held } }),
      ])
      if (!actor.things.includes(name)) doing.holding = false
      view.changed?.()
      return said
    },
    free: () => doing.holding || !actor || clock >= actor.busyUntil,
    doing: () => ({ ...doing }),
    pause(on) {
      doing.paused = on
      view.changed?.()
    },
    speed(share) {
      speed = share
    },
    shading(kind) {
      shading = kind
      const again = (): void => {
        if (shown) view.show(shown)
        else regrow()
      }
      // Flat faces want few and large triangles: the coarse body, if the page has it.
      if (kind === 'flat' && !coarse)
        void fetch('body-coarse.bin').then(async (answer) => {
          if (!answer.ok) return
          coarse = await readModel(new Uint8Array(await answer.arrayBuffer()))
          if (shading === 'flat') again()
        })
      again()
    },
    turn(on) {
      controls.autoRotate = on
      if (on) framed = false
    },
  }
  return view
}
