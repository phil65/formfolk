import { rgb } from '../figure/colors.js'
import type { Figure, FigureMeasures, Part, Vec3 } from '../figure/types.js'
import { USUAL } from '../person/shapes.js'
import type { Garment, Person, Shoes, Top } from '../person/types.js'
import { wearOf } from '../person/usual.js'
import { eyesOf, faceOn } from './face.js'
import { hairOn } from './hair.js'
import { Head, headOn } from './head.js'
import { Bones } from './joints.js'
import { armsOn, feetOn, legsOn, sleevesOn, thighUnder, trousersOn } from './limbs.js'
import { Cut, onRing, type Ring } from './mesh.js'
import { type Sizes, sizesOf, skinOf } from './sizes.js'
import { layerOut, ringAt, skirtOn, topOn, trunkOn, wedgeOn } from './trunk.js'

/** Id of this builder in `Figure.model`: its shapes come from here and not from a body file. */
export const PUPPET = 'puppet-0'

type Bottom = Extract<Garment, { kind: 'trousers' | 'skirt' }>
const isTop = (garment: Garment): garment is Top => ['shirt', 'sweater', 'jacket'].includes(garment.kind)
const isBottom = (garment: Garment): garment is Bottom => garment.kind === 'trousers' || garment.kind === 'skirt'
const isShoes = (garment: Garment): garment is Shoes => !isTop(garment) && !isBottom(garment)

/** How long an outline is. */
function girth(ring: Ring): number {
  let sum = 0
  for (let i = 0; i < 48; i++) {
    const [a, b] = [onRing(ring, i / 48), onRing(ring, (i + 1) / 48)]
    sum += Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)
  }
  return sum
}

/** The measures of the body that came out, not those of the text: an actor's steps are as long as these legs. */
function measuresOf(s: Sizes, eyes: number, bottom: Bottom | undefined): FigureMeasures {
  const at = (y: number) => girth(ringAt(s, y, 0))
  const chest = s.waist + 0.55 * (s.shoulder - s.waist)
  return {
    ...{ height: s.height, chest: at(chest), underbust: at((chest + s.waist) / 2), waist: at(s.waist), hip: at(s.hip) },
    ...{ neck: at(s.shoulder), shoulders: 2 * (s.wide.shoulder + s.arm.thick), arm: s.arm.long },
    ...{ upperArm: 2 * Math.PI * s.arm.thick, thigh: 2 * Math.PI * s.leg, inseam: s.crotch },
    ...{ eyeHeight: eyes, soleHeight: 0, seat: Math.max(thighUnder(s, bottom), s.hip - s.crotch) },
  }
}

/** Everything `lift` higher: a person on soles. */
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
 * A person as a puppet, whatever their `look` says: a simple round figure with a large round head on a small body, a
 * face of a few flat pieces, plain colours. No body file is needed; what comes out is a `Figure` that acts, packs and
 * draws like any other. `buildFigure` comes here for `look: puppet`, and `checkPerson` says which fields do not show.
 *
 * Experimental: how it looks and what it is called may change in any release.
 */
export function buildPuppet(person: Person): Figure {
  const sizes = sizesOf(person)
  const head = new Head(sizes.head)
  const eye = eyesOf(person)
  const bones = new Bones(sizes, head.face(eye.x, eye.y))
  const skin = skinOf(person)
  const wear = wearOf(person)
  const bottom = wear.find(isBottom)
  const tops = wear.filter(isTop)
  const shoes = wear.find(isShoes)

  const body = new Cut('skin', { kind: 'skin', roughness: 0.85 })
  headOn(body, head, bones, person)
  armsOn(body, bones, skin)
  legsOn(body, bones, skin)
  const cuts = [body, ...faceOn(head, person, [[bones.bone('head'), 1]]), hairOn(head, bones, person)]

  trunkOn(body, bones, sizes.shoulder, skin, -0.002 * sizes.height)
  const cloth = (garment: Garment) => new Cut(garment.kind, { kind: 'cloth', roughness: 0.92, doubleSided: true })
  if (bottom) {
    const cut = cloth(bottom)
    if (bottom.kind === 'skirt') skirtOn(cut, bones, bottom)
    else {
      trunkOn(cut, bones, sizes.waist, rgb(bottom.color ?? USUAL.trousers.color), layerOut(sizes, 0))
      trousersOn(cut, bones, bottom)
    }
    cuts.push(cut)
  }
  tops.forEach((top, layer) => {
    const cut = cloth(top)
    topOn(cut, bones, top, layer + 1)
    sleevesOn(cut, bones, top, layer)
    cuts.push(cut)
    if (layer === 0) wedgeOn(body, bones, top, layer + 1, skin)
  })
  const feet = shoes ? new Cut(shoes.kind, { kind: 'leather', roughness: 0.75 }) : body
  feetOn(feet, bones, skin, shoes)
  if (shoes) cuts.push(feet)

  const figure: Figure = {
    ...(person.name !== undefined && { name: person.name }),
    model: PUPPET,
    measures: measuresOf(sizes, bones.at('left_eye')[1], bottom),
    manner: person.manner ?? USUAL.manner,
    skeleton: bones.skeleton,
    parts: cuts.map((cut) => cut.part()).filter((part): part is Part => part !== undefined),
  }
  return sizes.sole > 0 ? lifted(figure, sizes.sole) : figure
}
