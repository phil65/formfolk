import { rgb } from '../figure/colors.js'
import { checkFigure } from '../figure/check.js'
import type { Figure, MaterialKind, Part, Vec3 } from '../figure/types.js'
import { type Problem, reasonOf } from '../person/problem.js'
import { USUAL } from '../person/shapes.js'
import type { Color, Person } from '../person/types.js'
import { boxOn } from './box.js'
import { checkDraft } from './check.js'
import { faceOn, noseOn } from './face.js'
import { type Body, bodyOf, formOn } from './forms.js'
import type { Bones } from './joints.js'
import { layDown } from './lap.js'
import { measuresOf } from './measures.js'
import { Cut, type Hang, loft, type Ring } from './mesh.js'
import { mirrored } from './mirror.js'
import type { Head, Trunk } from './surfaces.js'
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
function trunkOn(cut: Cut, trunk: Trunk, bones: Bones, color: Color): void {
  const { top, bottom } = trunk
  const rings = [0, 0.03, 0.07, 0.14, 0.24, 0.36, 0.48, 0.6, 0.72, 0.84, 0.93, 1].map((t) =>
    trunk.ring(top + (bottom - top) * t, -0.002 * bones.sizes.height),
  )
  loft(cut, rings, { color: rgb(color), hang: ([, y]) => bones.trunk(y), segments: 28 })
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

const listed = (problems: readonly Problem[]) => problems.map(({ message }) => `- ${message}`).join('\n')

/**
 * A figure from plain data: its joints laid by a few proportions, its forms as meshes that hang on them, a face that
 * moves. The name and the manner are the person's. It throws with all that is wrong with the data, as `checkDraft`
 * says it, and never hands out a figure that `checkFigure` finds an error in.
 *
 * Experimental: the data and what comes of it may change in any release.
 */
export function buildDraft(draft: Draft, person: Pick<Person, 'name' | 'manner'> = {}): Figure {
  const wrong = checkDraft(draft)
  if (wrong.length) throw new Error(`This is no figure yet:\n${listed(wrong)}`)
  const defect = `The draft ${draft.id} has no mistake that checkDraft knows, and no whole figure came of it: a defect of the look or of formfolk.`
  let figure: Figure
  try {
    figure = drawn(draft, person)
  } catch (cause) {
    throw new Error(`${defect}\n- ${reasonOf(cause)}`, { cause })
  }
  const broken = checkFigure(figure).filter(({ severity }) => severity === 'error')
  if (broken.length) throw new Error(`${defect}\n${listed(broken)}`)
  return figure
}

function drawn(draft: Draft, person: Pick<Person, 'name' | 'manner'>): Figure {
  const body = bodyOf(draft)
  const { bones, trunk } = body
  const { head } = bones
  const onHead = bones.joints('head')

  const [first, ...rest] = draft.parts
  const own = cutOf(first!, body, (cut) => {
    headOn(cut, head, onHead)
    if (draft.face?.nose) noseOn(cut, head, draft.face.nose, onHead)
  })
  if (trunk?.draft.color) trunkOn(own, trunk, bones, trunk.draft.color)
  const cuts = [own, ...faceOn(head, draft.face ?? {}, onHead), ...rest.map((part) => cutOf(part, body))]
  const parts = cuts.map((cut) => cut.part()).filter((part): part is Part => part !== undefined)
  const measures = measuresOf(draft, body, parts)
  layDown(bones, parts, measures.seat ?? 0)

  const figure: Figure = {
    ...(person.name !== undefined && { name: person.name }),
    model: draft.id,
    measures,
    manner: person.manner ?? USUAL.manner,
    skeleton: bones.skeleton,
    parts,
  }
  return draft.sole ? lifted(figure, draft.sole) : figure
}
