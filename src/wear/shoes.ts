import { USUAL } from '../person/shapes.js'
import type { Shoes } from '../person/types.js'
import { type Body, jointAt } from './body.js'
import type { Cut, Piece, Side, Sole } from './piece.js'

const SIDES: Side[] = ['left', 'right']

/** Shoes, boots or sandals as pieces: what is around the foot, and a sole under each. */
export function shoePieces(shoes: Shoes, body: Body): Piece[] {
  const usual = USUAL[shoes.kind]
  const color = shoes.color ?? usual.color
  const ankle = jointAt(body.facts, 'left_foot')[1]
  const sandals = shoes.kind === 'sandals'
  const welt = (sandals ? 0.08 : 0.16) * ankle
  const out = shoes.kind === 'boots' ? 0.005 : sandals ? 0.003 : 0.004
  const soles = SIDES.map((side): Sole => ({
    type: 'sole',
    side,
    color: shoes.soleColor ?? usual.soleColor,
    material: 'leather',
    height: shoes.soleHeight ?? usual.soleHeight,
    welt,
    out,
    edge: 0.003,
    ...(!sandals && { closed: true }),
  }))
  const leather = { type: 'cut', color, material: 'leather', out, rim: 0.004 } as const
  if (sandals) {
    const strap = { ...leather, smooth: 1 }
    const straps: Cut[] = [
      { ...strap, from: [{ limb: 'foot', along: [0.6, 0.76], height: [welt, 9] }] },
      { ...strap, from: [{ limb: 'foot', along: [0, 0.14], height: [welt, 0.95 * ankle] }] },
      {
        ...strap,
        from: [
          { limb: 'foot', height: [0.95 * ankle, 1.3 * ankle] },
          { limb: 'leg', height: [0.95 * ankle, 1.3 * ankle] },
        ],
      },
    ]
    return [...straps, ...soles]
  }
  const boots = shoes.kind === 'boots'
  const shaft = 0.93 - 0.41 * (shoes.shaft ?? USUAL.boots.shaft)
  const upper: Cut = {
    ...leather,
    from: boots
      ? [
          { limb: 'foot', height: [welt, 9] },
          { limb: 'leg', along: [shaft, 1] },
        ]
      : [
          { limb: 'foot', height: [welt, 1.15 * ankle] },
          { limb: 'leg', height: [0, 1.15 * ankle] },
        ],
    smooth: 3,
    covers: 'all',
  }
  return [upper, ...soles]
}
