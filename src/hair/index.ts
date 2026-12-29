import type { Maker } from '../figure/build.js'
import { mix, rgb } from '../figure/colors.js'
import { USUAL } from '../person/shapes.js'
import { hairOf, over } from '../person/usual.js'
import { cap } from './cap.js'
import { dressed, headOf } from './head.js'
import { sweep } from './lock.js'
import { ball, emptyMesh, hairPart } from './mesh.js'
import { STYLES } from './styles.js'

export { brows, lashes } from './face.js'
export { type Head, headOf } from './head.js'
export { type Lock, sweep } from './lock.js'
export { type HairGiven, type Hairdo, type Styler, STYLES } from './styles.js'

/** The hair of a person: nothing for `bald`. */
export const hair: Maker = (facts, person, made = []) => {
  const given = over(USUAL.hair, hairOf(person))
  if (given.style === 'bald') return { parts: [] }
  const head = dressed(facts, headOf(facts), made)
  const color = rgb(given.color)
  const hairdo = STYLES[given.style](head, {
    length: given.length,
    volume: given.volume,
    part: given.part,
    color,
    seed: [person.seed ?? 0, 'hair'],
  })
  const mesh = emptyMesh()
  const skin = rgb(person.skin?.color ?? USUAL.skin.color)
  const layer = mix(mix(color, [0, 0, 0], 0.08), skin, hairdo.scalp)
  cap(mesh, head, {
    lift: hairdo.lift,
    // Where the layer has hollows (between curls) it is darker.
    color: (az, down, lift) => mix(layer, [0, 0, 0], hairdo.hollow?.(az, down, lift) ?? 0),
    skin,
    fade: hairdo.fade,
  })
  for (const { centre, radius, color: own } of hairdo.balls ?? []) ball(mesh, centre, radius, own ?? layer, head.centre)
  for (const lock of hairdo.locks) sweep(mesh, lock)
  return { parts: [hairPart(facts, head, 'hair', mesh, hairdo)] }
}
