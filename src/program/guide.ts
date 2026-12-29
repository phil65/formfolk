/** Everything the writer of a figure program needs, as a text: what stands in tables here comes from the code. */
import { ACTED_SHAPES } from '../act/shapes.js'
import { MOST_MOVED, MOST_VERTICES, once, ROUND_BOX } from '../draft/count.js'
import { asked } from '../draft/told.js'
import { MATERIAL_KINDS } from '../figure/pack.js'
import type { MaterialKind, MeasureName } from '../figure/types.js'
import { JOINTS } from '../model/names.js'
import { MEASURE_NAMES } from '../person/shapes.js'
import type { Form, FormKind } from '../draft/types.js'
import { heardOf } from './hear.js'
import { TEST_PEOPLE } from './people.js'
import { DRAFT_TYPES, PROGRAM_TYPES, SMALL_PROGRAM } from './shown.js'

const code = (text: string, language = 'ts') => `\`\`\`${language}\n${text}\n\`\`\``
const table = (head: readonly string[], rows: readonly (readonly string[])[]) =>
  [head, head.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n')

// ── The contract ────────────────────────────────────────────────────────────

const contract = () => `# People drawn by a program

A figure program draws people its own way: as blocks, as stick figures, as pegs. A person's text names it,
\`look: blocks.figure.ts\`, and the same text then gives a person of that kind, who walks, sits, speaks and feels like any
other. It is one TypeScript file that returns a **draft**, a figure as plain data: forms, no vertices. formfolk checks the
draft, lays the 64 joints, draws the forms, makes the face move and works out the measures. All of this is experimental.

**It is judged by how it looks**: clearly one kind and no other, good proportions, people that can be told apart, a face that
reads from a few metres, and nothing that breaks when they walk and sit. It is a design of its own: never a copy of the
characters of an existing game, toy, show or film, and never the likeness of a real person.

## The file

- It is called \`<name>.figure.ts\`: small letters, the name of the kind.
- \`export default function figure(person, dice, set)\` returns the \`Draft\`. It is called once for each person.
- \`export const options = { … } as const\` is optional: up to 12 dials of the kind, each with a default. \`set\` has each as it is
  set, or its default. Everything has to hold at both ends of every option.
- It runs in a sandbox: no \`import\` or \`require\` when it runs, no network, files, clock, timers or \`Math.random\`, and about two
  seconds for a person. \`import type { Draft, … } from 'formfolk'\` is fine: types are left out before it runs, and with them the
  file can be checked like any other. Helpers (\`lerp\`, \`clamp\`, a blend of two colors) are written in the file itself.
- Nothing is kept from one call to the next, and what it returns is plain data: no functions, no classes, no \`NaN\`.
- \`dice\` is the only chance: \`dice.between('brow', -0.02, 0.02)\`. The same name for the same person is always the same number,
  so every decision needs a name of its own. What the text says counts; dice only move what it leaves open
  (\`person.given\`), and a little is enough.
- What the kind can not show, it leaves out: a stick figure has no waist. What it can show, it should: height, build, skin,
  hair by style and color, each garment by kind, color, sleeves and length.

## A whole small program

\`pegs.figure.ts\`:

${code(SMALL_PROGRAM)}`

// ── What it gets ────────────────────────────────────────────────────────────

/** One value a line where it is short, as people write data. */
function data(value: unknown, indent = ''): string {
  const flat = JSON.stringify(value)
    .replace(/"([a-zA-Z]\w*)":/g, ' $1: ')
    .replace(/,(?=\S)/g, ', ')
    .replace(/, {2}/g, ', ')
    .replace(/(?<=\w)\}|(?<=")\}|(?<=\])\}/g, ' }')
  if (typeof value !== 'object' || value === null || flat.length + indent.length < 110) return flat
  const inner = `${indent}  `
  if (Array.isArray(value)) return `[\n${value.map((one) => `${inner}${data(one, inner)},`).join('\n')}\n${indent}]`
  const lines = Object.entries(value).map(([key, one]) => `${inner}${key}: ${data(one, inner)},`)
  return `{\n${lines.join('\n')}\n${indent}}`
}

const person = () => {
  const anna = TEST_PEOPLE.find(({ who }) => who === 'Anna')!
  return `## What it gets

The types of \`person\`, \`dice\`, the options and the function, all of them exported by \`formfolk\`:

${code(PROGRAM_TYPES)}

\`Color\` is a text \`#rrggbb\`, \`Walk\` is calm, lively, tired or proud. \`Hair\` and the garments are shown as a person's text has them:
here nothing is left out.

Anna, as a program hears her:

${code(`const person = ${data(heardOf(anna.person))}`)}`
}

// ── What it gives ───────────────────────────────────────────────────────────

const draft = () => `## What it gives

All types of a draft, with every form and every field. Whatever is not in here is an error.

${code(DRAFT_TYPES)}

\`Vec3\` is \`[x, y, z]\`. The names of joints (\`JointName\`), face shapes (\`ShapeName\`), materials and measures are below.

### Places and axes

- Everything is in metres and stands barefoot on the floor: x to the person's left, y up, z to the front. **Sizes go from edge
  to edge**, never from the middle. \`height\` is the crown, hair may be higher. Shoes have their soles below 0, down to \`-sole\`.
- The arms point 45° down and to the side in this pose. A form with \`base: 'left_arm'\` (or elbow, hand, finger) is
  written as on an arm that hangs straight down: \`[0, -0.1, 0]\` is 10 cm further along it, z is still the front. With any other
  joint for a base, and with none, the axes are those of the room.
- \`hips\` lies \`0.015 × height\` above the hip joints \`left_leg\` and \`right_leg\`, in the middle, not at the waist. The spine goes up
  from there to \`neck\` at the top of the trunk; \`head\` is inside the head, a little above the chin.
- \`bones.places\` moves one joint. Joints further out do **not** follow: they stay where the lengths put them, so give the
  elbow and the hand places too when the arm begins elsewhere.
- **In the face** x and y have the same unit, half of the head's height, from the middle of the head: y 1 is the crown and -1
  the chin, x is 1 at the same distance to the person's left. On a head of 0.3 × 0.36 m the edge is at x = 0.83.
- **A place on the head**, \`base: { turn, high }\`: \`turn\` 0 is the front, 90 the left ear, 180 the back, -90 the right ear;
  \`high\` 1 the crown, 0 the middle, -1 the chin. \`over\` lifts it off the surface. The axes there are those of the room.
- A \`cap\` has the same degrees and heights in its \`line\`. Below -1 it goes on down past the chin, for long hair: then
  give \`hangs\` (about 0), from where on it hangs straight down. Its rows of \`thick\` go down as far as the line does.
- \`gap\` is how far an open jacket is open at its hem, in degrees around the trunk; its upper edge is open 0.55 of that.
- In \`HeardShoes\`, \`shaft\` is a share of the shin: a boot goes up to \`ankle + shaft × (knee - ankle)\`.

### What bends and what hangs

- A form with one joint in \`on\` is stiff and goes with that joint. \`tube\` and \`line\` bend where their joints do.
- \`on: 'cloth'\` is free cloth below the hips: a skirt. It swings over the legs and lies down on the lap of who sits. \`on: 'tail'\`
  hangs from the hips behind and at the sides and only its front goes with the legs: a coat, open or not. \`cloth\` does
  this by itself; boxes and rings do with \`on\`. Cloth bends at the hips and at the knee only, so what reaches over the
  knee needs an edge there: two boxes that meet at the height of the knee, or rows of rings.
- \`cloth\` and \`flat\` with \`lies: 'trunk'\` need a \`trunk\`. A kind without one gives it without a \`color\`: it is not drawn.
- \`both: true\` draws a form again on the other side, with left and right swapped in every name: joints, \`on\`, and
  the shapes in \`moves\`. So a cheek on the left with \`both\` moves for \`cheek_raiser_l\` alone, and its mirror for
  \`cheek_raiser_r\`. Name both sides only for a form that goes over the middle, without \`both\`.
- The face moves by itself: eyes, lids, brows and mouth of \`face\` answer all shapes an actor uses. \`moves\` is for what you put
  there besides: a cheek, a beard, a tooth.`

// ── Names ───────────────────────────────────────────────────────────────────

/** What an actor or a stage does with a measure; the others are only told. */
const USED: Partial<Record<MeasureName | 'seat' | 'eyeHeight', string>> = {
  eyeHeight: 'where they look from; it follows from the eyes, a program can not set it',
  inseam: 'the length and the speed of steps',
  thigh: 'where a hand lies on the lap: as far over the bone as a thigh this thick is',
  seat: 'from the hip joints down to the seat under them: a wrong one sits in the chair or over it',
}
const MATERIALS: Record<MaterialKind, string> = {
  skin: 'matt',
  eye: 'shines a little',
  tooth: 'shines a little',
  cloth: 'dull, drawn from both sides',
  hair: 'dull, drawn from both sides',
  leather: 'between skin and cloth: shoes',
}

/** Joints without their side, and fingers in a word. */
function jointList(): string {
  const plain = JOINTS.filter((name) => !name.startsWith('right_') && !name.includes('_hand_'))
  const words = plain.map(
    (name) => `\`${name.startsWith('left_') ? `left_${name.slice(5)}\` / \`right_${name.slice(5)}` : name}\``,
  )
  const fingers = [...new Set(JOINTS.flatMap((name) => /^left_hand_(\w+)_\d$/.exec(name)?.[1] ?? []))]
  return `${words.join(', ')}; and on each hand \`left_hand_<finger>_<n>\` with the fingers ${fingers.join(', ')} and n from 1 at the palm to 4 at the tip`
}

const names = () => `## Names

**Joints** (${JOINTS.length}): ${jointList()}. \`left_arm\` is the joint of the shoulder that the upper arm turns in, \`left_shoulder\` the
collarbone; \`left_leg\` is the hip joint, \`left_foot\` the ankle, \`left_toe_base\` where the toes bend. Fingers move also when a
hand is a mitten: hang it on \`left_hand\`, and its tip on \`left_hand_middle_1\` if it should close.

**Face shapes** for \`moves\`, those an actor uses (${ACTED_SHAPES.length}, \`_l\` and \`_r\` counted alone): ${asked(ACTED_SHAPES)}. \`jaw_drop\` opens the
mouth, \`lip_corner_puller\` smiles, \`eyes_closed\` blinks.

**Materials**: ${MATERIAL_KINDS.map((kind) => `\`${kind}\` (${MATERIALS[kind]})`).join(', ')}. \`roughness\` of a part goes from 0, a
mirror, to 1, chalk.

**Measures** are worked out from the bones, the trunk and what is drawn. Give one in \`measures\` only where that is wrong. An
actor reads these:

${table(
  ['Measure', 'For'],
  Object.entries(USED).map(([name, use]) => [`\`${name}\``, use]),
)}

The others are told to whoever asks how large a figure is: ${MEASURE_NAMES.filter((name) => !(name in USED))
  .map((name) => `\`${name}\``)
  .join(', ')}.`

// ── What it costs ───────────────────────────────────────────────────────────

const color = '#000000'
const ring = { at: [0, 0, 0], wide: 1, deep: 1 } as const
/** One of each kind, as people write it. */
const COST: Record<FormKind, readonly (readonly [string, Form])[]> = {
  box: [['a box with sharp edges', { kind: 'box', size: [1, 1, 1], color }]],
  ball: [['a ball (14 `sides`)', { kind: 'ball', size: [1, 1, 1], color }]],
  line: [
    [
      'a curved line through 3 points (10 `sides`)',
      {
        kind: 'line',
        points: [
          [0, 0, 0],
          [0, 1, 0],
          [1, 1, 0],
        ],
        thick: 1,
        color,
      },
    ],
    [
      'a straight one from point to point',
      {
        kind: 'line',
        points: [
          [0, 0, 0],
          [0, 1, 0],
        ],
        thick: 1,
        straight: true,
        color,
      },
    ],
  ],
  tube: [
    [
      'a limb over 3 joints (16 `sides`)',
      { kind: 'tube', joints: ['left_arm', 'left_elbow', 'left_hand'], thick: 1, color },
    ],
  ],
  rings: [['a skin over 6 rings (20 `sides`)', { kind: 'rings', rings: [ring, ring, ring, ring, ring, ring], color }]],
  cloth: [['a sheet of cloth', { kind: 'cloth', from: 1, to: 0, out: 0, color }]],
  flat: [
    [
      'a flat piece with corners',
      {
        kind: 'flat',
        lies: 'face',
        corners: [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        color,
      },
    ],
    ['a round one', { kind: 'flat', lies: 'face', at: [0, 0], size: [1, 1], color }],
  ],
  cap: [['a cap of hair', { kind: 'cap', line: 0, thick: 1, color }]],
}

function costs(): string {
  const rows = Object.values(COST)
    .flat()
    .map(([what, form]) => [what, `${once(form)}`])
  const boxes = ([1, 2, 4, 8] as const).map((steps) => [
    `a box with round edges, \`steps: ${steps}\`${steps === 8 ? ' (or left out)' : steps === 1 ? ' (a bevel)' : ''}`,
    `${ROUND_BOX[steps]}`,
  ])
  const said = (n: number) => n.toLocaleString('en-US')
  return `## What it costs

At most ${said(MOST_VERTICES)} vertices a figure, counted before it is built, and at most ${said(MOST_MOVED)} places in \`moves\`, a vertex counted
once for each shape. Below 15,000 is good: a film has several people. The head, the face and the trunk take up to 2,700.
\`both\` doubles a form.

${table(['Form', 'Vertices'], [...rows, ...boxes])}

Edges of 2 cm on a box that is seen from three metres need no more than \`steps: 2\`; keep 4 and 8 for the head.`
}

// ── How to work ─────────────────────────────────────────────────────────────

const work = () => `## How to work

Write, try it out until nothing is wrong, make pictures, **look at them**, and improve what you see. The first version is never
the good one: at least three rounds of pictures.

A trial (\`tryProgram\`) draws ${TEST_PEOPLE.length} people at the usual options and again with every option at each of its ends, lets each walk, speak
and sit, and says what is wrong: the place in the draft, \`parts[2].forms[0].thick\`, and what to write. They are:

${TEST_PEOPLE.map(({ who, about }) => `- ${who}: ${about.replace(new RegExp(`^${who}(, )?:? ?`), '')}`).join('\n')}

What to look for in pictures:

- **Everybody side by side**, from the front, the side and behind: who is who, who is taller, who is stout? Does the head sit on
  the body? Are hands and feet of a sensible size? Is Bare decent, and the child a child?
- **Faces** from the front and half from the side: does nothing float over the head or sink into it, is hair off the eyes?
- **Moods**: calm, smile, laugh, angry, sad, surprised, asleep. Can they be told apart from a few metres?
- **A walk** from the side: feet on the floor and not in it, no knee through a skirt, no hole at hip, knee and elbow.
- **Sitting** in a skirt, in an open coat, with long hair: the skirt lies on the lap, the coat hangs behind, the hands lie on the
  thighs, nobody sits in the chair or over it, no hair goes through the shoulders.
- **Every option** at its ends.`

const PARTS = { contract, person, draft, names, costs, work } as const
export type GuidePart = keyof typeof PARTS
/** The parts of the guide, in their order. */
export const GUIDE_PARTS = Object.keys(PARTS) as readonly GuidePart[]

/**
 * How to write a figure program, as Markdown for an agent: all of it, or one part. `contract`: the file, its rules and
 * a small program; `person`: what it gets, with the types; `draft`: what it gives, every form and field; `names`: joints,
 * face shapes, materials, measures; `costs`: vertices; `work`: trying it out, and what to look for in pictures.
 */
export const figureGuide = (part?: GuidePart): string =>
  `${(part ? [part] : GUIDE_PARTS).map((name) => PARTS[name]()).join('\n\n')}\n`
