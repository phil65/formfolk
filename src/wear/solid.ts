import { type Body, limbsOf } from './body.js'
import type { Solid } from './piece.js'
import { addPoint, type Sheet, sheetOf } from './sheet.js'

/** Eight directions around a circle, without a sine: the same numbers in every engine. */
const AROUND: readonly (readonly [number, number])[] = [
  [1, 0],
  [Math.SQRT1_2, Math.SQRT1_2],
  [0, 1],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [-1, 0],
  [-Math.SQRT1_2, -Math.SQRT1_2],
  [0, -1],
  [Math.SQRT1_2, -Math.SQRT1_2],
]

/** The skin vertex of a limb that is nearest to a place down and around it. */
function vertexAt(body: Body, at: Solid['at']): number {
  const { facts, count } = body
  const limbs = limbsOf(at)
  let best = -1
  let least = Infinity
  for (let v = 0; v < count; v++) {
    if (!limbs.includes(facts.limb[v]!)) continue
    const around = facts.around[v]! - at.around
    const distance = (0.6 * (facts.along[v]! - at.along)) ** 2 + (around - Math.round(around)) ** 2
    if (distance < least) {
      least = distance
      best = v
    }
  }
  return best
}

/**
 * A small solid on the cloth: a disc or a box that lies on what is worn there (`under` says how far over the skin
 * that is) and moves with the skin vertex it sits on.
 */
export function solidSheet(body: Body, piece: Solid, under: Float32Array): Sheet {
  const { facts, normals } = body
  const sheet = sheetOf(piece.material)
  const v = vertexAt(body, piece.at)
  if (v < 0) return sheet
  const n = [normals[v * 3]!, normals[v * 3 + 1]!, normals[v * 3 + 2]!] as const
  // Two directions on the cloth: to the side and upwards.
  const flat = Math.sqrt(n[0] * n[0] + n[2] * n[2])
  const side = flat > 1e-6 ? ([n[2] / flat, 0, -n[0] / flat] as const) : ([1, 0, 0] as const)
  const up = [
    n[1] * side[2] - n[2] * side[1],
    n[2] * side[0] - n[0] * side[2],
    n[0] * side[1] - n[1] * side[0],
  ] as const
  const base = Math.max('box' in piece.shape ? piece.out : 0, under[v]! + 0.0003)
  const [wide, tall] =
    'disc' in piece.shape ? [piece.shape.disc, piece.shape.disc] : [piece.shape.box[0] / 2, piece.shape.box[1] / 2]
  const thick = 'disc' in piece.shape ? piece.out : piece.shape.box[2]
  const joints = Array.from(facts.joints.subarray(v * 4, v * 4 + 4))
  const weights = Array.from(facts.weights.subarray(v * 4, v * 4 + 4), (weight) => weight / 255)
  const point = (x: number, y: number, over: number) =>
    addPoint(
      sheet,
      {
        position: [0, 1, 2].map(
          (a) => facts.positions[v * 3 + a]! + (base + over) * n[a]! + x * side[a]! + y * up[a]!,
        ) as unknown as [number, number, number],
        joints,
        weights,
      },
      piece.color,
    )
  // A box has its corners where a disc has every second of its eight points, pushed out to the corners.
  const corners =
    'disc' in piece.shape ? AROUND : AROUND.map(([x, y]) => [Math.sign(x) || 0, Math.sign(y) || 0] as const)
  const low = corners.map(([x, y]) => point(x * wide, y * tall, 0))
  const high = corners.map(([x, y]) => point(x * wide, y * tall, thick))
  const top = point(0, 0, thick)
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8
    sheet.index.push(low[i]!, low[j]!, high[j]!, low[i]!, high[j]!, high[i]!, high[i]!, high[j]!, top)
    sheet.source.push(-1, -1, -1)
  }
  return sheet
}
