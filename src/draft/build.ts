import { rgb } from '../figure/colors.js'
import type { Figure, FigureMeasures, MaterialKind, Part, Skeleton, Vec3 } from '../figure/types.js'
import { JOINTS } from '../model/names.js'
import { USUAL } from '../person/shapes.js'
import type { Person } from '../person/types.js'
import { boxOn } from './box.js'
import { checkDraft } from './check.js'
import { faceOn, noseOn } from './face.js'
import { type Body, formOn } from './forms.js'
import { Bones, lengthsOf } from './joints.js'
import { Cut, type Hang, loft, type Ring } from './mesh.js'
import { mirrored } from './mirror.js'
import { Head, Trunk } from './surfaces.js'
import { clamp } from './tools.js'
import type { Draft, Form, PartDraft } from './types.js'

const ROUGHNESS: Record<MaterialKind, number> = {
  ...{ skin: 0.85, eye: 0.45, tooth: 0.5, cloth: 0.92, hair: 0.9, leather: 0.75 },
}

function materialOf({ material: kind, roughness = ROUGHNESS[kind] }: PartDraft): Part['material'] {
  // Cloth and hair are sheets with two sides.
  return { kind, roughness, ...((kind === 'cloth' || kind === 'hair') && { doubleSided: true }) }
}

function headOn(cut: Cut, head: Head, hang: Hang): void {
  const color = rgb(head.draft.color)
  if (head.box) {
    const half: Vec3 = [head.draft.wide / 2, head.half, head.draft.deep / 2]
    const place = ([x, y, z]: Vec3): Vec3 => [x, head.middle + y, z]
    boxOn(cut, half, head.draft.round ?? 0, place, color, () => hang)
    return
  }
  const rows = 24
  const rings = Array.from({ length: rows + 1 }, (_, r): Ring => {
    // Rows closer together at both ends, where the surface turns away.
    const t = clamp((2 * r) / rows - 1, -0.995, 0.995)
    const up = t * (1.5 - 0.5 * t * t)
    const flat = Math.sqrt(1 - up * up)
    const [x, high] = head.at([flat, up, 0])
    const [, , z] = head.at([0, up, flat])
    return { at: [0, high, 0], u: [0, 0, z], v: [x, 0, 0] }
  })
  loft(cut, rings, { color, hang: () => hang, segments: 40 })
}

/** The bare trunk, a little inside of itself, so that cloth lies over it. */
function trunkOn(cut: Cut, trunk: Trunk, bones: Bones): void {
  const { top, bottom } = trunk
  const rings = [0, 0.03, 0.07, 0.14, 0.24, 0.36, 0.48, 0.6, 0.72, 0.84, 0.93, 1].map((t) =>
    trunk.ring(top + (bottom - top) * t, -0.002 * bones.sizes.height),
  )
  loft(cut, rings, { color: rgb(trunk.draft.color), hang: ([, y]) => bones.trunk(y), segments: 28 })
}

/** The part of a form and of what it mirrors; the first ones are those that move with the face. */
function cutOf(part: PartDraft, body: Body, own?: (cut: Cut) => void): Cut {
  const cut = new Cut(part.name, materialOf(part))
  own?.(cut)
  const sides = part.forms.flatMap((form): Form[] => ('both' in form && form.both ? [form, mirrored(form)] : [form]))
  for (const moving of [true, false]) {
    for (const form of sides) if ((form.moves !== undefined) === moving) formOn(cut, form, body)
  }
  return cut
}

/** Places of the vertices that follow a joint more than any other, free cloth left out. */
function follow(parts: readonly Part[], { skinning }: Skeleton, name: string): Vec3[] {
  const wanted = skinning.map(({ follows, drape }) => !drape && JOINTS[follows] === name)
  return parts.flatMap(({ positions, joints }) =>
    Array.from(positions.subarray(0, positions.length / 3), (_, v) => v)
      .filter((v) => wanted[joints[v * 4]!])
      .map((v): Vec3 => [positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!]),
  )
}
const span = (places: readonly Vec3[], a: number) => {
  const all = places.map((at) => at[a]!)
  return all.length ? Math.max(...all) - Math.min(...all) : 0
}

/** What an actor and a reader want to know, from the bones, the trunk and what was drawn. */
function measuresOf(draft: Draft, bones: Bones, trunk: Trunk | undefined, parts: readonly Part[]): FigureMeasures {
  const { hip, shoulder, arm, shoulderWidth, height } = bones.sizes
  const thigh = follow(parts, bones.skeleton, 'left_leg')
  const upperArm = follow(parts, bones.skeleton, 'left_arm')
  const hips = follow(parts, bones.skeleton, 'hips')
  const joint = bones.at('left_leg')
  const crotch = trunk?.bottom ?? Math.min(hip, ...hips.map(([, y]) => y))
  // A thigh that lies level on a seat has its back down.
  const back = Math.max(0, ...thigh.map(([, , z]) => joint[2] - z))
  // Around a leg or an arm: as if it were as wide as it is deep.
  const around = (places: readonly Vec3[]) => Math.PI * span(places, 2)
  const waist = hip + 0.24 * (shoulder - hip)
  const chest = waist + 0.55 * (shoulder - waist)
  const at = (y: number) => trunk?.girth(y) ?? 0
  return {
    ...{ height, chest: at(chest), underbust: at((chest + waist) / 2), waist: at(waist), hip: at(hip) },
    ...{ neck: at(shoulder), shoulders: shoulderWidth + span(upperArm, 2), arm, upperArm: around(upperArm) },
    ...{ thigh: Math.max(0.05, around(thigh)), inseam: Math.max(0.05, crotch) },
    ...{ eyeHeight: bones.at('left_eye')[1], soleHeight: 0, seat: Math.max(back, hip - crotch) },
    ...draft.measures,
  }
}

/** Everything `lift` higher: a figure on soles. */
function lifted(figure: Figure, lift: number): Figure {
  const higher = ([x, y, z]: Vec3): Vec3 => [x, y + lift, z]
  const { joints, skinning } = figure.skeleton
  return {
    ...figure,
    measures: { ...figure.measures, eyeHeight: figure.measures.eyeHeight + lift, soleHeight: lift },
    skeleton: {
      joints: joints.map((joint) => ({ ...joint, rest: higher(joint.rest) })),
      skinning: skinning.map((joint) =>
        joint.drape ? { ...joint, drape: { ...joint.drape, rest: higher(joint.drape.rest) } } : joint,
      ),
    },
    parts: figure.parts.map((part) => ({
      ...part,
      positions: part.positions.map((value, i) => (i % 3 === 1 ? value + lift : value)),
    })),
  }
}

/**
 * A figure from plain data: its joints laid by a few proportions, its forms as meshes that hang on them, a face that
 * moves. The name and the manner are the person's. It throws with all that is wrong with the data, as `checkDraft`
 * says it.
 *
 * Experimental: the data and what comes of it may change in any release.
 */
export function buildDraft(draft: Draft, person: Pick<Person, 'name' | 'manner'> = {}): Figure {
  const errors = checkDraft(draft)
  if (errors.length) {
    throw new Error(`This is no figure yet:\n${errors.map(({ message }) => `- ${message}`).join('\n')}`)
  }
  const lengths = lengthsOf(draft)
  const head = new Head(draft.head, draft.height)
  const [x, y] = draft.face?.eyes?.at ?? [0.3, 0.05]
  const bones = new Bones(lengths, head, head.face(x, y), draft.bones?.places)
  const trunk = draft.trunk && new Trunk(draft.trunk, lengths)
  const body: Body = { bones, ...(trunk && { trunk }) }
  const onHead = bones.joints('head')

  const [first, ...rest] = draft.parts
  const own = cutOf(first!, body, (cut) => {
    headOn(cut, head, onHead)
    if (draft.face?.nose) noseOn(cut, head, draft.face.nose, onHead)
  })
  if (trunk) trunkOn(own, trunk, bones)
  const cuts = [own, ...faceOn(head, draft.face ?? {}, onHead), ...rest.map((part) => cutOf(part, body))]
  const parts = cuts.map((cut) => cut.part()).filter((part): part is Part => part !== undefined)

  const figure: Figure = {
    ...(person.name !== undefined && { name: person.name }),
    model: draft.id,
    measures: measuresOf(draft, bones, trunk, parts),
    manner: person.manner ?? USUAL.manner,
    skeleton: bones.skeleton,
    parts,
  }
  return draft.sole ? lifted(figure, draft.sole) : figure
}
