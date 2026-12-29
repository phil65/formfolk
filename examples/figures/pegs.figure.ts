import type { Draft, FigureDice, Form, HeardPerson, OptionsOf } from 'formfolk'

export const options = {
  belly: { type: 'number', minimum: 0.7, maximum: 1.4, default: 1, description: 'How wide the peg is.' },
  feet: { type: 'boolean', default: true, description: 'Small feet; without them it stands on two sticks.' },
} as const

/** Turned wooden pegs: a round head, a trunk like a bell, limbs as sticks. */
export default function figure(person: HeardPerson, dice: FigureDice, set: OptionsOf<typeof options>): Draft {
  const { height, skin, wear } = person
  // The outermost top is the one that shows.
  const top = wear.findLast((one) => one.kind === 'shirt' || one.kind === 'sweater' || one.kind === 'jacket')
  const skirt = wear.find((one) => one.kind === 'skirt')
  const trousers = wear.find((one) => one.kind === 'trousers')
  const shoes = wear.find((one) => one.kind === 'shoes' || one.kind === 'boots' || one.kind === 'sandals')
  const hip = 0.36 * height
  const shoulder = 0.72 * height
  // Small differences from the measures and from the dice, which the text would have overruled.
  const wide = 0.2 * height * set.belly * (person.body.waist / (0.5 * person.height)) ** 0.7
  const eyes = person.given.includes('face.eyes.apart') ? 0 : dice.between('eyes', -0.03, 0.03)
  const cloth: Form[] = []
  if (skirt)
    cloth.push({
      kind: 'cloth',
      from: hip + 0.05 * height,
      to: hip * (1 - 0.8 * skirt.length),
      out: [
        [0, 0.06 + 0.1 * skirt.flare],
        [hip + 0.05 * height, 0.008],
      ],
      color: skirt.color,
    })
  // A tail: its back hangs over the seat of who sits.
  if (top)
    cloth.push({ kind: 'cloth', from: shoulder, to: hip - 0.03 * height, out: 0.016, on: 'tail', color: top.color })
  const limb = (joint: 'arm' | 'leg', color: string): Form => ({
    ...{ kind: 'line', thick: 0.035 * height, both: true, color },
    points:
      joint === 'arm'
        ? [{ base: 'left_arm' }, { base: 'left_elbow' }, { base: 'left_hand' }]
        : [{ base: 'left_leg' }, { base: 'left_knee' }, { base: 'left_foot' }],
  })
  return {
    ...{ id: 'pegs-1', height, sole: shoes?.soleHeight ?? 0 },
    bones: { hip, shoulder, shoulderWidth: wide + 0.05 * height, hipWidth: 0.5 * wide, arm: 0.27 * height },
    head: { wide: 0.25 * height, tall: 0.27 * height, deep: 0.24 * height, color: skin.color },
    face: {
      eyes: { at: [0.36 + eyes, 0.05], size: [0.13, 0.2], color: '#1c1c1c', light: '#ffffff' },
      brows: { at: [0.36 + eyes, 0.38], size: [0.26, 0.05], color: person.face.brows.color },
      mouth: { y: -0.4, wide: 0.45, lips: 0.02, color: person.face.mouth.color, inside: '#3d1219', tongue: '#d4676a' },
    },
    trunk: {
      wide: [
        [hip, wide],
        [shoulder, 0.7 * wide],
      ],
      color: trousers?.color ?? skin.color,
    },
    parts: [
      { name: 'skin', material: 'skin', forms: [limb('arm', top && top.sleeves > 0.7 ? top.color : skin.color)] },
      {
        ...{ name: 'legs', material: 'cloth' },
        forms: [
          limb('leg', trousers?.color ?? skin.color),
          ...(set.feet
            ? [
                {
                  kind: 'ball',
                  base: 'left_foot',
                  at: [0, -0.02 * height, 0.02 * height],
                  size: [0.05 * height, 0.05 * height, 0.11 * height],
                  both: true,
                  color: shoes?.color ?? skin.color,
                } as const,
              ]
            : []),
        ],
      },
      { name: 'clothes', material: 'cloth', forms: cloth },
      {
        ...{ name: 'hair', material: 'hair' },
        forms:
          person.hair.style === 'bald'
            ? []
            : [
                {
                  kind: 'cap',
                  line: {
                    eased: [
                      [0, 0.5],
                      [90, 0],
                      [180, person.hair.style === 'long' ? -0.9 : -0.5],
                    ],
                  },
                  thick: 0.05 + 0.08 * person.hair.volume,
                  color: person.hair.color,
                },
              ],
      },
    ],
  }
}
