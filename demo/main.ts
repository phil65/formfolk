import { EXAMPLES, checkPerson, personGuide, type Person, type Problem } from '../src/index.js'
import { puppetNotes } from '../src/puppet/notes.js'
import { openChat, type Desk } from './chat.js'
import { buildSliders } from './sliders.js'
import { fieldOf, readText, withField, type Path } from './text.js'
import { createView, type Shading, type View } from './view.js'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const source = $<HTMLTextAreaElement>('source')
const problems = $<HTMLUListElement>('problems')
const describe = $<HTMLPreElement>('describe')
const loading = $<HTMLDivElement>('loading')

let view: View | undefined = undefined
/** What the last change of the text came to, for the agent. */
let report = ''

function list(found: readonly Problem[], unreadable?: string): void {
  const items = unreadable
    ? [{ severity: 'error', message: unreadable }]
    : found.length
      ? found
      : [{ severity: 'fine', message: 'Nothing wrong with it.' }]
  problems.replaceChildren(
    ...items.map(({ severity, message }) =>
      Object.assign(document.createElement('li'), { className: severity, textContent: message }),
    ),
  )
}

/** Reads the text, says what is wrong with it and grows what is right; the last good person stays on view. */
function update(): void {
  const read = readText(source.value)
  if ('error' in read) {
    source.classList.add('bad')
    list([], read.error)
    report = `The text is not YAML: ${read.error}`
    return
  }
  const found = checkPerson(read.value, { judge: view ? (person) => view!.judge(person) : undefined })
  const wrong = found.some(({ severity }) => severity === 'error')
  source.classList.toggle('bad', wrong)
  list(found)
  const lines = found.map(({ severity, message }) => `${severity}: ${message}`)
  if (wrong) {
    sliders.refresh(read.value)
    report = `Not grown, the text has errors:\n${lines.join('\n')}`
    return
  }
  let grew = 'The text is fine.'
  if (view) {
    try {
      grew = view.show(read.value as Person)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      source.classList.add('bad')
      list([], message)
      sliders.refresh(read.value)
      report = `Not grown: ${message}`
      return
    }
  }
  // After growing: a slider of a field the text leaves out shows what the body came out with.
  sliders.refresh(read.value)
  describe.textContent = grew
  report = [...lines, grew].join('\n')
}

let waiting = 0
function later(): void {
  clearTimeout(waiting)
  waiting = window.setTimeout(update, 120)
}

function write(text: string): void {
  source.value = text
  update()
}

const sliders = buildSliders({
  tabs: $('tabs'),
  fields: $('fields'),
  set: (path: Path, value: unknown) => write(withField(source.value, path, value)),
  grown: (path) => view?.grown(path),
  idle(path, person) {
    if (fieldOf(person, ['look']) !== 'puppet') return undefined
    // Somebody with this field alone, and the haircut, on which it depends what shows of the hair.
    const alone = path.reduceRight<unknown>((inner, key) => ({ [key]: inner }), 1) as { hair?: object }
    const style = fieldOf(person, ['hair', 'style'])
    // A bald head has no hair to cut: the check says so for every look, the puppet's notes leave it to that.
    if (path[0] === 'hair' && path[1] !== 'style' && style === 'bald') return 'does nothing on a bald head'
    return puppetNotes({ ...alone, hair: { ...alone.hair, style } } as Person).find(
      (note) => note.path.join() === path.join(),
    )?.message
  },
})

const examples = $<HTMLSelectElement>('examples')
for (const { name, about } of EXAMPLES) examples.append(new Option(about, name))
examples.addEventListener('change', () => write(EXAMPLES.find(({ name }) => name === examples.value)?.text ?? ''))
$('another').addEventListener('click', () =>
  write(withField(source.value, ['seed'], Math.floor(Math.random() * 100000))),
)
source.addEventListener('input', later)

/** A row of buttons; with `first`, one of them is on. */
function choice(host: HTMLElement, names: readonly string[], pick: (name: string) => void, first?: string): void {
  const buttons = names.map((name) => {
    const button = Object.assign(document.createElement('button'), { textContent: name })
    button.addEventListener('click', () => {
      if (first !== undefined) for (const other of buttons) other.setAttribute('aria-pressed', String(other === button))
      pick(name)
    })
    return button
  })
  host.replaceChildren(...buttons)
  buttons.find((button) => button.textContent === first)?.setAttribute('aria-pressed', 'true')
}

/** A list to pick one from. */
function picker(id: string, names: readonly string[], pick: (name: string) => void): HTMLSelectElement {
  const select = $<HTMLSelectElement>(id)
  select.replaceChildren(...names.map((name) => new Option(name)))
  select.addEventListener('change', () => pick(select.value))
  return select
}

const none = 'there is nobody to see: this page has no 3D view'
const desk: Desk = {
  text: () => source.value,
  async write(text) {
    write(text)
    return report
  },
  picture: async (name, at) => {
    if (!view) throw new Error(none)
    return view.picture(name, at)
  },
  act: (orders) => (view ? view.tell(orders) : `Not done: ${none}.`),
  format: personGuide(),
  orders: '',
  views: ['front', 'side', 'back', 'face'],
}

const chat = $('chat')
let opened = false
$('chat-toggle').addEventListener('click', async () => {
  chat.hidden = !chat.hidden
  if (opened || chat.hidden) return
  opened = true
  try {
    await openChat(chat, desk)
  } catch (error) {
    opened = false
    chat.textContent = `The chat could not be loaded: ${error instanceof Error ? error.message : String(error)}`
  }
})

write(EXAMPLES[0]?.text ?? 'name: Somebody\n')
// For whoever tries the page from the console or drives it with a browser tool.
Object.assign(window, { desk })

view = await createView($<HTMLCanvasElement>('view'))
if (view) {
  const stage = view
  loading.hidden = true
  Object.assign(desk, { views: stage.views, orders: stage.guide })
  choice($('views'), stage.views, (name) => stage.look(name), stage.views[0])
  const poses = picker('poses', stage.poses, (pose) => stage.tell([{ pose }]))
  const feelings = picker('feelings', stage.feelings, (feel) => stage.tell([{ feel }]))
  const looks = picker('looks', stage.looks, (look) => stage.tell([{ look: look === 'nothing' ? null : look }]))
  choice($('acts'), stage.acts, (name) => stage.act(name))
  const sit = [...$('acts').children].find((button) => button.textContent === 'sit')
  const things = picker('things', stage.things, () => {})
  const places = picker('places', stage.places, () => {})
  const fetch = $<HTMLButtonElement>('fetch')
  const said = $<HTMLOutputElement>('said')
  fetch.addEventListener('click', () => {
    const hand = $<HTMLSelectElement>('hand').value as 'left' | 'right'
    const not = stage
      .fetch(things.value, places.value, hand)
      .split('\n')
      .filter((line) => line.startsWith('Not done'))
    said.textContent = not.join(' ')
    said.hidden = !not.length
  })
  $<HTMLSelectElement>('speed').addEventListener('change', (event) =>
    stage.speed(Number((event.target as HTMLSelectElement).value)),
  )
  const pause = $<HTMLButtonElement>('pause')
  pause.addEventListener('click', () => stage.pause(!stage.doing().paused))
  // The controls show what the person does, whoever told them: a button, or the agent.
  stage.changed = () => {
    const doing = stage.doing()
    poses.value = doing.pose
    feelings.value = doing.feeling
    if (![...looks.options].some((option) => option.value === doing.looks)) looks.add(new Option(doing.looks))
    looks.value = doing.looks
    fetch.textContent = doing.holding ? 'put it back' : 'take it'
    for (const id of ['things', 'places', 'hand']) $<HTMLSelectElement>(id).disabled = doing.holding
    if (sit) sit.textContent = doing.sitting ? 'stand up' : 'sit'
    pause.textContent = doing.paused ? 'go on' : 'pause'
    pause.setAttribute('aria-pressed', String(doing.paused))
  }
  const clock = $<HTMLOutputElement>('clock')
  setInterval(() => {
    clock.textContent = `${stage.now().toFixed(1)} s`
    fetch.disabled = !stage.free()
  }, 100)
  $<HTMLSelectElement>('shading').addEventListener('change', (event) =>
    stage.shading((event.target as HTMLSelectElement).value as Shading),
  )
  $<HTMLInputElement>('turn').addEventListener('change', (event) =>
    stage.turn((event.target as HTMLInputElement).checked),
  )
  update()
} else {
  loading.textContent = 'No 3D here (the body model or WebGL is missing): text, check and sliders still work.'
}
