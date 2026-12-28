/** What a person has who says nothing about it: for who grows a figure. The values themselves are `USUAL`. */
import { USUAL } from './shapes.js'
import type { Garment, Hair, Person } from './types.js'

/** The seed of the body or the face: its own, else the person's; none is the most likely one. */
export const seedOf = (person: Person, part: 'body' | 'face'): number | undefined => person[part]?.seed ?? person.seed

/** What they wear, from the inside out: shirt, trousers and shoes when the file says nothing, nothing for `[]`. */
export const wearOf = (person: Person): Garment[] => person.wear ?? USUAL.wear.map((garment) => ({ ...garment }))

/** Their hair: a short crop when the file says nothing. */
export const hairOf = (person: Person): Hair => person.hair ?? { style: USUAL.hair.style }
