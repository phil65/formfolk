/** People to try a program out on: the examples, and those that kinds of people break at. */
import { EXAMPLE_PEOPLE, EXAMPLES } from '../person/examples.js'
import type { Person } from '../person/types.js'

export interface TestPerson {
  /** What to call them, also those whose text has no name. */
  who: string
  /** What they are there for, in a sentence. */
  about: string
  person: Person
}

const HARD: readonly TestPerson[] = [
  { who: 'Nobody', about: 'Says nothing: all is as usual.', person: { name: 'Nobody' } },
  {
    who: 'Tall',
    about: 'A man of 2.05 m in boots.',
    person: {
      ...{ name: 'Tall', seed: 12, body: { build: 'man', height: 2.05 }, hair: { style: 'buzz' } },
      wear: [{ kind: 'sweater' }, { kind: 'trousers' }, { kind: 'boots' }],
    },
  },
  {
    who: 'Child',
    about: 'A child of 1.1 m in a skirt and sandals.',
    person: {
      ...{ name: 'Child', seed: 5, body: { height: 1.1 }, hair: { style: 'ponytail', color: '#c9a227' } },
      wear: [{ kind: 'shirt', color: '#4f86c6' }, { kind: 'skirt', color: '#d1495b' }, { kind: 'sandals' }],
    },
  },
  {
    who: 'Bare',
    about: 'Bald and without any clothes: draw something decent.',
    person: { name: 'Bare', seed: 9, hair: { style: 'bald' }, wear: [] },
  },
  {
    who: 'Skirt',
    about: 'A stout woman in a short wide skirt: it has to lie on her lap when she sits.',
    person: {
      ...{
        name: 'Skirt',
        seed: 21,
        body: { build: 'woman', height: 1.6, waist: 1.05, hip: 1.2 },
        hair: { style: 'bob' },
      },
      wear: [
        { kind: 'shirt', color: '#f0e6d2', neck: 'v' },
        { kind: 'skirt', color: '#2f7f7b', length: 0.32, flare: 0.8 },
        { kind: 'shoes', color: '#7a2e35' },
      ],
    },
  },
  {
    who: 'Coat',
    about: 'An open coat over a long skirt, and long hair: all that hangs, on somebody who sits.',
    person: {
      ...{ name: 'Coat', seed: 33, body: { build: 'woman', height: 1.75 }, manner: 'proud' },
      hair: { style: 'long', length: 0.9, volume: 0.8, part: 'middle', color: '#7a3b24' },
      wear: [
        { kind: 'shirt', color: '#e9e5dc' },
        { kind: 'jacket', color: '#77783c', length: 1, open: true },
        { kind: 'skirt', color: '#7a2e35', length: 0.85, flare: 0.5 },
        { kind: 'boots', color: '#3a2c25' },
      ],
    },
  },
  {
    who: 'Curls',
    about: 'Full curls and five garments: the most vertices a kind comes to.',
    person: {
      ...{
        name: 'Curls',
        seed: 44,
        body: { build: 'man', height: 1.82 },
        face: { eyes: { size: 1.5 }, ears: { size: 1 } },
      },
      hair: { style: 'curls', length: 1, volume: 1, color: '#2b1d16' },
      wear: [
        { kind: 'shirt', color: '#efe6d0', neck: 'collar', sleeves: 1 },
        { kind: 'sweater', color: '#c0392b', neck: 'roll' },
        { kind: 'jacket', color: '#2f3e55', open: true, length: 0.8 },
        { kind: 'trousers', color: '#4a6584', flare: 0.3 },
        { kind: 'boots', color: '#6b4a32', shaft: 0.8 },
      ],
    },
  },
]

/** The sixteen people a figure program should be tried on. Each is valid. */
export const TEST_PEOPLE: readonly TestPerson[] = [
  ...EXAMPLES.map(({ name, about }, i) => ({
    who: EXAMPLE_PEOPLE[i]?.name ?? name,
    about,
    person: EXAMPLE_PEOPLE[i]!,
  })),
  ...HARD,
]
