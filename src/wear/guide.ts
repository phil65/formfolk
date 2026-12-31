/** Everything the writer of a `.wear.ts` garment program needs, as Markdown: tables and types come from the code. */
import { MATERIAL_KINDS } from '../figure/pack.js'
import { MAX_EASE, MAX_PIECES, MAX_PLEATS, MAX_REGIONS, MAX_RINGS, MAX_WEAR_VERTICES } from './check.js'
import { PIECE_TYPES, SMALL_WEAR_PROGRAM, WEAR_PROGRAM_TYPES } from './shown.js'
import { WEAR_TEST_PEOPLE } from './trial.js'

const code = (text: string, language = 'ts') => `\`\`\`${language}\n${text}\n\`\`\``
const table = (head: readonly string[], rows: readonly (readonly string[])[]) =>
  [head, head.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n')

const contract = () => `# Garments drawn by a program

A garment program (\`<name>.wear.ts\`) builds a custom garment as plain \`Piece[]\` data — capes, kimonos, aprons,
pleated dresses, tunics, armour — so the same garment fits every body without touching vertices. A person's text names
it in \`wear\`:

\`\`\`yaml
wear:
  - { kind: shirt, color: "#e9e5dc" }
  - { kind: trousers, color: "#2f3e55" }
  - { kind: custom, from: cape.wear.ts, color: "#7a2e35", values: { length: 0.75 } }
  - { kind: boots }
\`\`\`

formfolk never runs code from a file itself: the host runs \`<name>.wear.ts\` in its sandbox and hands the resulting
\`Piece[]\` to \`buildFigure(person, model, { wear })\` or runs \`await runWearProgram(program, person, model)\`.

## The file

- Named \`<name>.wear.ts\`: small letters, e.g. \`cape.wear.ts\`.
- \`export default function wear(body, dice, set)\` returns \`Piece[]\`. Called once per body.
- \`export const options = { … } as const\` is optional: up to 12 dials of the garment, each with a default. \`set\` has
  each option over its default. Everything must hold at both ends of every option.
- Runs in a sandbox: no runtime \`import\` or \`require\`, no network, files, clock or \`Math.random\`.
  \`import type { HeardBody, OptionsOf, Piece, WearDice } from 'formfolk'\` is fine (types are erased before running).
  Write small helpers (\`clamp\`, \`shade\`, \`lerp\`) inside the file itself.
- Pure and deterministic: return plain JSON-serialisable \`Piece[]\` (no functions, classes or \`NaN\`). Use \`dice\` for
  any variation.

## A whole small program

\`cape.wear.ts\`:

${code(SMALL_WEAR_PROGRAM)}`

const body = () => `## What it gets

The types of \`body\`, \`dice\`, options and the function, all exported by \`formfolk\`:

${code(WEAR_PROGRAM_TYPES)}

- \`body.levels\` gives vertical positions directly on the torso scale (\`Region.level\` and \`Ring.level\`): \`0\` is the
  base of the neck, \`waist\` is \`0.6\`, \`hips\` is \`0.86\`, \`crotch\` is \`1\`, and \`thigh\`, \`knee\`, \`calf\`, \`ankle\`,
  \`floor\` scale automatically to the person's legs.
- \`body.heights\` gives the same landmarks in metres over bare soles (for \`Region.height\`).
- \`body.garment\` gives the entry's \`color\` and \`fit\`; \`body.given\` lists what the person's text explicitly set.`

const pieces = () => `## What it gives

A garment program returns \`Piece[]\` (at least 1, at most ${MAX_PIECES} pieces). Each piece is a \`cut\`, \`sole\` or \`solid\`:

${code(PIECE_TYPES)}

### Coordinates and tips

- **Limbs**: \`torso\`, \`neck\`, \`arm\`, \`hand\`, \`leg\`, \`foot\`. Omit \`side\` for both sides, or set \`"left"\` / \`"right"\`.
- **\`along\`** goes \`0\` to \`1\` down a limb (arm: shoulder 0, elbow 0.5, wrist 1; leg: hip 0, knee 0.5, ankle 1).
- **\`around\`** goes \`0\` to \`1\` around a limb: \`0\` is front center, \`0.25\` left, \`0.5\` back, \`0.75\` right. A wrap
  range like \`[0.9, 0.1]\` selects the front strip; \`[0.12, 0.88]\` selects the back and sides (leaving the front open).
- **\`falls\`**: \`{ share: 1 }\` lets a torso cut hang smoothly from bust, belly and shoulder blades; set \`until: body.levels.waist\` to gather it back in at the waist.
- **\`hang\`**: free-cloth rings hanging below the cut's lowest \`level\`. Set \`tail: true\` for coats and capes so the
  back hangs behind a seated person; omit \`tail\` (or \`false\`) for skirts and dresses so the person sits on it.
- **\`pleats\`**: on any \`Ring\`, \`{ count, depth, sharp? }\` adds radial pleats or gathers (\`sharp: 0\` soft ruffles,
  \`sharp: 1\` crisp accordion folds). Ramp \`depth\` up from the top ring to the hem so pleats emerge smoothly.
- **Materials**: ${MATERIAL_KINDS.map((m) => `\`${m}\``).join(', ')} (default \`cloth\`).

### Limits

${table(
  ['Limit', 'Maximum'],
  [
    ['Pieces per garment', `${MAX_PIECES}`],
    ['Regions in `from` / `covers`', `${MAX_REGIONS}`],
    ['`ease` entries per cut', `${MAX_EASE}`],
    ['`hang` rings per cut', `${MAX_RINGS}`],
    ['`pleats.count` per ring', `${MAX_PLEATS}`],
    ['Vertices per built garment', MAX_WEAR_VERTICES.toLocaleString('en-US')],
  ],
)}`

const work = () => `## How to work

Write the file, check it with \`tryWearProgram\` (or \`bun scripts/try-wear.ts <file> --pictures <folder>\`), **look at
the pictures**, and refine.

\`tryWearProgram\` tests the garment on ${WEAR_TEST_PEOPLE.length} bodies at the usual options and at both ends of every option, and checks
\`stand\`, \`stride\`, \`sit\`, \`squat\` and \`arms-up\` poses for non-finite vertices and floor penetration:

${WEAR_TEST_PEOPLE.map(({ who, about }) => `- ${who}: ${about}`).join('\n')}

What to check in pictures:

- **Front, three-quarter, side, back** across average, tall, slim and heavy builds: clean neckline, no skin poking
  through, balanced proportions.
- **Poses** (\`stand\`, \`stride\`, \`sit\`, \`squat\`): free cloth clears the knees in a stride, tails hang behind when
  seated, hems stay above the floor in a squat.
- **Both ends of every option**: nothing clips or collapses at the minimum or maximum.`

const PARTS = { contract, body, pieces, work } as const
export type WearGuidePart = keyof typeof PARTS
/** The parts of the garment program guide, in their order. */
export const WEAR_GUIDE_PARTS = Object.keys(PARTS) as readonly WearGuidePart[]

/**
 * How to write a `.wear.ts` garment program, as Markdown for an agent: all of it, or one part
 * (`contract`, `body`, `pieces`, `work`).
 */
export const wearGuide = (part?: WearGuidePart): string =>
  `${(part ? [part] : WEAR_GUIDE_PARTS).map((name) => PARTS[name]()).join('\n\n')}\n`
