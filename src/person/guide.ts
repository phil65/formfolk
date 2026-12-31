/** The format as a text for an agent that writes people: the fields from the table, the mistakes with their real answers. */
import { checkPerson } from './check.js'
import { EXAMPLES } from './examples.js'
import { type Field, isGroup, LATER, PERSON, type Shape, WEAR } from './shapes.js'

const INTRO = `# People as text

A person is a small YAML file, \`anna.person.yaml\`. Everything in it is optional: \`{}\` is the average person in plain
clothes. The same text always grows the same person, so write only what matters and let the rest follow.

- **Body in metres.** The measures you give are met, the others follow from them and from \`build\`.
- **Face in deviations**, from -3 to 3: 0 is the average, 1 more than about 84 in 100 people have, 2 is striking.
- **Colors are \`"#rrggbb"\` in quotes.** Without quotes YAML reads a \`#\` as the start of a comment.
- **\`wear\` goes from the inside out.** Left out: shirt, trousers and shoes. \`[]\`: nothing.
- **\`seed\`** makes another person from the same text: \`seed: 7\` alone is somebody.
- **\`style\`** leaves real proportions: \`{ head: 1.3, eyes: 1.5 }\` is a cartoon. Measures still hold for the body.
- **\`look: puppet\`** makes a simple round figure with a large head and a small body from the same text. Its height
  is met, other measures only make it stouter, slimmer or longer in the leg; \`neck\`, \`underbust\`, \`jaw.chin\`,
  \`cheeks.width\` and \`plain\` do not show. A child is a puppet with a small height, from 1 m up: a natural
  person is an adult.
- **\`look: blocks.figure.ts\`** has that program draw them, or with options
  \`{ from: blocks.figure.ts, values: { edge: 0.3 } }\`.
- \`left\` and \`right\` are the person's own.
- Who somebody is stands here; what they do and feel is said in the film.

Check the text after writing it: every error says what to write instead. Then look at a picture.`

interface Row {
  name: string
  field: Field
}

/** The fields of a group with those of the groups in it, as `nose.width`. */
function rowsOf(shape: Shape, before = ''): Row[] {
  return Object.entries(shape).flatMap(([key, entry]) =>
    isGroup(entry) ? rowsOf(entry.fields, `${before}${key}.`) : [{ name: `${before}${key}`, field: entry }],
  )
}

function table(shape: Shape): string {
  const rows = rowsOf(shape).map(({ name, field }) => {
    return `| \`${name}\` | ${field.text} | ${field.must.brief} | ${field.usual ?? ''} |`
  })
  return ['| Field | What | May be | Left out |', '| --- | --- | --- | --- |', ...rows].join('\n')
}

function fields(): string {
  const top = Object.fromEntries(Object.entries(PERSON).filter(([, entry]) => !isGroup(entry)))
  const groups = Object.entries(PERSON).flatMap(([key, entry]) => {
    if (!isGroup(entry)) return []
    const usual = entry.usual ? ` Left out: ${entry.usual}.` : ''
    return [`### ${key}\n\n${entry.text}${usual}\n\n${table(entry.fields)}`]
  })
  const wear = [
    ['Tops', 'at most one of each, in this order from the inside out', WEAR.top],
    ['On the legs', 'one of them', WEAR.bottom],
    ['Dress', 'bodice and skirt in one; goes under sweaters, jackets and coats', WEAR.dress],
    ['On the feet', 'one of them', WEAR.shoes],
    ['Custom', 'a `.wear.ts` program (`docs/wear.md`)', WEAR.custom],
  ] as const
  return [
    `## Fields\n\n${table(top)}`,
    ...groups,
    '### wear\n\nA list of garments, each with a `kind`.',
    ...wear.map(([title, rule, shape]) => `**${title}** (${rule}):\n\n${table(shape)}`),
  ].join('\n\n')
}

function later(): string {
  const reasons = [...new Set(Object.values(LATER))]
  const lines = reasons.map((reason) => {
    const words = Object.keys(LATER).filter((word) => LATER[word] === reason)
    return `- ${words.join(', ')}: ${reason}.`
  })
  return ['## Not there yet', '', 'Leave these out; the check says the same.', '', ...lines].join('\n')
}

/** What agents get wrong, as it is written and as the reader hands it in. */
const MISTAKES: readonly (readonly [written: string, given: unknown])[] = [
  ['`skin:` `color: #d9a07e`', { skin: { color: null } }],
  ['`body: { height: 168 }`', { body: { height: 168 } }],
  ['`body: { leg: 0.8 }`', { body: { leg: 0.8 } }],
  ['`weight: 80`', { weight: 80 }],
  ['`age: 70`', { age: 70 }],
  ['`face: { nose: { width: 5 } }`', { face: { nose: { width: 5 } } }],
  ['`style: { head: 130 }`', { style: { head: 130 } }],
  ['`hair: bob`', { hair: 'bob' }],
  ['`hair: { style: ponytails }`', { hair: { style: 'ponytails' } }],
  ['`wear: [{ kind: tshirt }]`', { wear: [{ kind: 'tshirt' }] }],
  ['`wear: [{ kind: gloves }]`', { wear: [{ kind: 'gloves' }] }],
  ['`wear: [{ kind: shirt, color: navy }]`', { wear: [{ kind: 'shirt', color: 'navy' }] }],
  ['`wear: [{ kind: shirt, sleeves: long }]`', { wear: [{ kind: 'shirt', sleeves: 'long' }] }],
  ['`wear: [{ kind: jacket }, { kind: shirt }]`', { wear: [{ kind: 'jacket' }, { kind: 'shirt' }] }],
  ['`wear: [{ kind: trousers }, { kind: trousers }]`', { wear: [{ kind: 'trousers' }, { kind: 'trousers' }] }],
  ['`body: { height: 1.2 }`', { body: { height: 1.2 } }],
  ['`body: { waist: 0.45 }`', { body: { waist: 0.45 } }],
]

function mistakes(): string {
  const rows = MISTAKES.map(([written, given]) => {
    const [first] = checkPerson(given)
    const answer = first ? `${first.severity === 'warning' ? 'warning: ' : ''}${first.message}` : 'fine'
    return `| ${written} | ${answer} |`
  })
  return ['## Mistakes and their answers', '', '| Written | Answer |', '| --- | --- |', ...rows].join('\n')
}

/** Whole files that show the format at work. */
const SHOWN = ['anna', 'pip', 'stranger']

function examples(): string {
  const shown = SHOWN.flatMap((name) => EXAMPLES.find((example) => example.name === name) ?? [])
  const texts = shown.map(({ file, text }) => `\`${file}\`:\n\n\`\`\`yaml\n${text.trim()}\n\`\`\``)
  return ['## Examples', ...texts].join('\n\n')
}

/** The format for an agent, as Markdown: short enough for the reference of a skill. */
export const personGuide = (): string => `${[INTRO, fields(), later(), mistakes(), examples()].join('\n\n')}\n`
