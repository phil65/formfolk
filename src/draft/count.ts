/** How many vertices a draft asks for, worked out from its numbers before any is made: at most so many. */
import { betweenOf, FALL } from './forms.js'
import { LINE_SIDES, ROUND, stepsOf } from './line.js'
import type { Draft, Form } from './types.js'

/** Most vertices of a figure: a puppet has about 9,000. A face shape names a vertex in two bytes, so no part may have more than 65,536. */
export const MOST_VERTICES = 50_000
/** Most places that `moves` may ask for, each vertex counted once for every face shape: a puppet's face has about 10,000. */
export const MOST_MOVED = 100_000
/** The head, the face and the trunk together, with everything a face can have. */
const BODY = 2700

/** A skin over rings, with a lid at each end. */
const skin = (rings: number, sides: number) => rings * sides + 2 * (sides + 1)
/** A flat piece in columns and rows, with a front, and sides that go down. */
const sheet = (columns: number, rows: number) => (columns + 1) * (rows + 1) + 4 * (columns + rows)

/**
 * A box with round edges, by its `steps`: the corners of a grid of so many and two on each edge, without those inside of
 * it. A bevel has three for each corner of the box.
 */
export const ROUND_BOX = { 1: 24, 2: 4 ** 3 - 2 ** 3, 4: 6 ** 3 - 4 ** 3, 8: 10 ** 3 - 8 ** 3 }

/** Vertices of a form for one side, at most. */
export function once(form: Form): number {
  switch (form.kind) {
    case 'rings':
      return skin(form.rings.length, form.sides ?? 20)
    case 'ball': {
      const { sides = 14 } = form
      return skin(Math.max(4, Math.round(sides / 2)) + 1, sides)
    }
    case 'box':
      return form.round ? ROUND_BOX[form.steps ?? 8] : 24
    case 'line':
      return skin(stepsOf(form).length + 2 * ROUND.length, form.sides ?? LINE_SIDES)
    case 'tube': {
      const { joints, from = 0, to = 1, round, sides = 16 } = form
      const ends = (from === 0 ? ROUND.length : 0) + (round ? ROUND.length : 0)
      return skin(ends + 2 + betweenOf(joints.length, from, to).length, sides)
    }
    case 'cloth':
      return form.closed ? skin(FALL.length + 1, 28) : sheet(36, FALL.length - 1)
    case 'flat':
      return form.corners ? sheet(8, 6) : 37 + 2 * 18
    case 'cap':
      return sheet(88, 14)
  }
}

/** A form, and what it mirrors. */
const verticesOf = (form: Form): number => once(form) * ('both' in form && form.both ? 2 : 1)

export interface Count {
  /** Of each part by its place, and of the body itself. */
  parts: number[]
  all: number
  /** Vertices that `moves` moves, once for each face shape. */
  moved: number
}
export function countOf({ parts }: Draft): Count {
  const sum = (numbers: readonly number[]) => numbers.reduce((total, one) => total + one, 0)
  const each = parts.map(({ forms }) => sum(forms.map(verticesOf)))
  const moved = parts.map(({ forms }) =>
    sum(forms.map((form) => (form.moves ? verticesOf(form) * Object.keys(form.moves).length : 0))),
  )
  return { parts: each, all: BODY + sum(each), moved: sum(moved) }
}
