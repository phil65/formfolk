/** The same form on the other side, as data: x turns round, and so do left and right in every name. */
import type { ShapeName } from '../model/names.js'
import type { JointName, Vec3 } from '../figure/types.js'
import { across } from './joints.js'
import type { Base, FlatForm, Form, Joints, LinePoint, Move, On } from './types.js'

const flip = ([x, y, z]: Vec3): Vec3 => [-x + 0, y, z]
/** A turn seen in a mirror: about x it stays. */
const turnedRound = ([x, y, z]: Vec3): Vec3 => [x, -y + 0, -z + 0]

const jointsAcross = (joints: Joints): Joints =>
  typeof joints === 'string'
    ? across(joints)
    : Object.fromEntries(Object.entries(joints).map(([name, share]) => [across(name as JointName), share]))

function onAcross(on: On): On {
  if (on === 'trunk' || on === 'cloth' || on === 'tail') return on
  if (typeof on === 'string' || !('stops' in on)) return jointsAcross(on as Joints)
  const stops = (on.stops as [number, Joints][]).map(([at, joints]): [number, Joints] => [
    on.axis === 'x' ? -at : at,
    jointsAcross(joints),
  ])
  return { axis: on.axis, stops }
}

/** `mouth_left` is `mouth_right`, `eyes_look_left_l` is `eyes_look_right_r`, `lip_funneler_lb` is `lip_funneler_rb`. */
export const shapeAcross = (shape: ShapeName): ShapeName =>
  shape
    .replace(/_(left|right)(?=_|$)/, (_, side) => (side === 'left' ? '_right' : '_left'))
    .replace(/_([lr])([bt]?)$/, (_, side, half) => `_${side === 'l' ? 'r' : 'l'}${half}`) as ShapeName

const moveAcross = ({ by, size, turn }: Move): Move => ({
  ...(by && { by: flip(by) }),
  ...(size && { size }),
  ...(turn && { turn: turnedRound(turn) }),
})
function baseAcross(base: Base): Base {
  if (typeof base === 'string') return across(base)
  if ('turn' in base) return { ...base, turn: -base.turn }
  const [from, to] = base.between
  return { ...base, between: [across(from), across(to)] }
}
/** A place and what it hangs on, for a form as for a point of a line. */
const placeAcross = ({ at, base, on }: { at?: Vec3; base?: Base; on?: On }) => ({
  ...(at && { at: flip(at) }),
  ...(base !== undefined && { base: baseAcross(base) }),
  ...(on !== undefined && { on: onAcross(on) }),
})
const isPlace = (point: LinePoint): point is Vec3 => Array.isArray(point)
const pointAcross = (point: LinePoint): LinePoint => (isPlace(point) ? flip(point) : placeAcross(point))

export function mirrored<F extends Form>(form: F): F {
  const { base, on, moves, turn } = form as Extract<Form, { kind: 'ball' }>
  const shared = {
    ...form,
    ...placeAcross({ ...(base !== undefined && { base }), ...(on !== undefined && { on }) }),
    ...(turn && { turn: turnedRound(turn) }),
    ...(moves && {
      moves: Object.fromEntries(
        Object.entries(moves).map(([shape, move]) => [shapeAcross(shape as ShapeName), moveAcross(move)]),
      ),
    }),
  } as Form
  return placesAcross(shared) as F
}

function placesAcross(form: Form): Form {
  if (form.kind === 'rings') return { ...form, rings: form.rings.map((ring) => ({ ...ring, at: flip(ring.at) })) }
  if (form.kind === 'line') return { ...form, points: form.points.map(pointAcross) }
  if (form.kind === 'tube') return { ...form, joints: form.joints.map(across) }
  if (form.kind === 'flat') return flatAcross(form)
  if (form.kind === 'ball' || form.kind === 'box') return { ...form, ...(form.at && { at: flip(form.at) }) }
  return form
}

const flatAcross = (form: FlatForm): FlatForm => ({
  ...form,
  ...(form.corners && { corners: form.corners.map(([x, y]) => [-x, y] as const) }),
  ...(form.at && { at: [-form.at[0], form.at[1]] as const }),
})
