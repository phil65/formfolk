import { MEASURES, PERSON_SCHEMA } from '../src/index.js'
import { fieldOf, type Path } from './text.js'

type Schema = {
  [key: string]: unknown
  properties?: Record<string, Schema>
  enum?: string[]
  anyOf?: Schema[]
  description?: string
}

interface Control {
  path: Path
  row: HTMLElement
  /** Shows what the text has, or what applies without it. */
  show(written: unknown, grown: number | undefined): void
}

export interface Sliders {
  /** After the text changed: every control shows what it says now. */
  refresh(person: unknown): void
}

interface Options {
  tabs: HTMLElement
  fields: HTMLElement
  /** Writes one field into the text; `undefined` removes it. */
  set(path: Path, value: unknown): void
  /** What grew for a field that the text leaves out, e.g. a measure the body ended up with. */
  grown(path: Path): number | undefined
  /** Why a field does nothing for this person, if it does nothing. */
  idle(path: Path, person: unknown): string | undefined
}

const TABS: { name: string; groups: string[] }[] = [
  { name: 'Body', groups: ['look', 'body'] },
  { name: 'Face', groups: ['face'] },
  { name: 'Style', groups: ['style'] },
  { name: 'Looks', groups: ['skin', 'hair', 'manner'] },
]

const el = <T extends HTMLElement = HTMLElement>(tag: string, props: object = {}) =>
  Object.assign(document.createElement(tag), props) as T

/** What a field's description says applies when it is left out. */
function usual(schema: Schema): string | undefined {
  return /Left out: "?(#[0-9a-fA-F]{6}|-?[\d.]+|[a-z]+)"?\.?$/.exec(schema.description ?? '')?.[1]?.replace(/\.$/, '')
}

function range(path: Path, schema: Schema): [number, number, number] {
  const adult = path[0] === 'body' ? MEASURES[path[1] as keyof typeof MEASURES]?.adult : undefined
  const low = adult?.[0] ?? (schema.minimum as number)
  const high = adult?.[1] ?? (schema.maximum as number)
  return [low, high, high - low > 4 ? 0.1 : high - low > 0.9 ? 0.01 : 0.005]
}

function field(label: string, path: Path, schema: Schema, options: Options): Control | undefined {
  const row = el('div', { className: 'field' })
  row.dataset.about = schema.description ?? ''
  const name = el('span', { textContent: label })
  const reset = el<HTMLButtonElement>('button', { textContent: '×', title: 'Leave it out' })
  reset.addEventListener('click', () => options.set(path, undefined))
  const head = el('span')
  const out = el('output')
  head.append(out, reset)
  const mark = (written: unknown) => {
    row.classList.toggle('unset', written === undefined)
    reset.hidden = written === undefined
  }

  // A look is one of some words or a file: the words are what one can choose here.
  const words = schema.enum ?? schema.anyOf?.find((one) => one.enum)?.enum
  if (words) {
    const select = el<HTMLSelectElement>('select')
    select.append(el('option', { value: '', textContent: `(${usual(schema) ?? 'left out'})` }))
    for (const value of words) select.append(el('option', { value, textContent: value }))
    select.addEventListener('change', () => options.set(path, select.value || undefined))
    row.append(name, head, select)
    options.fields.append(row)
    return {
      path,
      row,
      show(written) {
        select.value = typeof written === 'string' ? written : ''
        mark(written)
      },
    }
  }
  if (schema.type === 'string' && schema.pattern) {
    const color = el<HTMLInputElement>('input', { type: 'color' })
    color.addEventListener('input', () => options.set(path, color.value))
    row.append(name, head, color)
    options.fields.append(row)
    return {
      path,
      row,
      show(written) {
        color.value =
          typeof written === 'string' && /^#[0-9a-f]{6}$/i.test(written) ? written : (usual(schema) ?? '#888888')
        mark(written)
      },
    }
  }
  if (schema.type === 'number' && schema.minimum !== undefined && schema.maximum !== undefined) {
    const [low, high, step] = range(path, schema)
    const slider = el<HTMLInputElement>('input', {
      type: 'range',
      min: String(low),
      max: String(high),
      step: String(step),
    })
    slider.addEventListener('input', () => options.set(path, Number(slider.value)))
    row.append(name, head, slider)
    options.fields.append(row)
    return {
      path,
      row,
      show(written, grown) {
        const value = typeof written === 'number' ? written : (grown ?? Number(usual(schema) ?? (low + high) / 2))
        if (document.activeElement !== slider) slider.value = String(value)
        out.textContent = Number.isFinite(value) ? String(Number(value.toFixed(3))) : ''
        mark(written)
      },
    }
  }
  return undefined
}

/** Sliders, pickers and colours for the fields of the format, made from its schema. */
export function buildSliders(options: Options): Sliders {
  const root = (PERSON_SCHEMA as Schema).properties ?? {}
  const controls: Control[] = []
  let person: unknown = {}

  const fill = (tab: (typeof TABS)[number]) => {
    options.fields.replaceChildren()
    controls.length = 0
    const add = (label: string, path: Path, schema: Schema) => {
      if (schema.properties) {
        options.fields.append(el('h3', { className: 'part', textContent: label }))
        for (const [key, inner] of Object.entries(schema.properties)) add(key, [...path, key], inner)
        return
      }
      if (path.at(-1) === 'seed') return
      const control = field(label, path, schema, options)
      if (control) controls.push(control)
    }
    for (const group of tab.groups) {
      const schema = root[group]
      if (!schema) continue
      if (schema.properties) for (const [key, inner] of Object.entries(schema.properties)) add(key, [group, key], inner)
      else add(group, [group], schema)
    }
    show()
  }
  const show = () => {
    for (const { path, row, show: shows } of controls) {
      shows(fieldOf(person, path), options.grown(path))
      // Turned off with the reason; what is written can still be left out.
      const why = options.idle(path, person)
      row.classList.toggle('idle', why !== undefined)
      row.title = why ?? row.dataset.about ?? ''
      for (const input of row.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select'))
        input.disabled = why !== undefined
    }
  }

  const buttons = TABS.map((tab) => {
    const button = el('button', { textContent: tab.name })
    button.addEventListener('click', () => {
      for (const other of buttons) other.setAttribute('aria-pressed', String(other === button))
      fill(tab)
    })
    return button
  })
  options.tabs.append(...buttons)
  buttons[0]!.click()

  return {
    refresh(next) {
      person = next
      show()
    },
  }
}
