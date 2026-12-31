import type {
  BoxForm,
  Draft,
  FaceDraft,
  FigureDice,
  Form,
  HeardPerson,
  HeardShoes,
  HeardTop,
  OptionsOf,
  PartDraft,
  Vec3,
} from 'formfolk'

// Block people: everybody is stacked from blocks with bevelled edges. What sets them apart: a low wide head, lower arms
// and shins heavier than the upper ones (they swallow the joint, so a bent limb stays closed), big square hands and
// feet, and clothes that are a second, slightly larger set of blocks.

export const options = {
  edge: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.45,
    description: 'How round the edges are: 0 sawn, 1 soft.',
  },
  chunky: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.5,
    description: 'How heavy head, limbs, hands and feet are.',
  },
  trim: { type: 'boolean', default: true, description: 'Small blocks on clothes: buttons, pockets, cuffs, buckles.' },
} as const

type Size = readonly [wide: number, deep: number]
type More = Omit<Partial<BoxForm>, 'kind' | 'at' | 'size' | 'color'>

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const between2 = (a: Size, b: Size, t: number): Size => [mix(a[0], b[0], t), mix(a[1], b[1], t)]
const more = ([wide, deep]: Size, by: number): Size => [wide + by, deep + by]

function blend(a: string, b: string, t: number): string {
  const at = (color: string, i: number) => Number.parseInt(color.slice(1 + 2 * i, 3 + 2 * i), 16)
  const mixed = [0, 1, 2].map((i) => Math.round(mix(at(a, i), at(b, i), clamp(t, 0, 1))))
  return `#${mixed.map((n) => n.toString(16).padStart(2, '0')).join('')}`
}
const dark = (color: string, t: number) => blend(color, '#14101a', t)
const light = (color: string, t: number) => blend(color, '#ffffff', t)

/** What a body of each build measures around, as shares of its height. */
const USUAL = {
  man: { chest: 0.618, waist: 0.49, hip: 0.567 },
  woman: { chest: 0.6, waist: 0.45, hip: 0.647 },
  person: { chest: 0.6, waist: 0.5, hip: 0.61 },
}
/** How wide the blocks of the trunk are for that. */
const WIDE = {
  man: { chest: 0.24, waist: 0.204, hip: 0.202 },
  woman: { chest: 0.202, waist: 0.17, hip: 0.218 },
  person: { chest: 0.22, waist: 0.19, hip: 0.208 },
}
type Place = 'chest' | 'waist' | 'hip'
/** Boxes with round edges are cut in so few strips that the bevel still shows: they are blocks. */
const STEPS = 2

export default function figure(person: HeardPerson, dice: FigureDice, set: OptionsOf<typeof options>): Draft {
  const { height: H, body, face, style, hair, wear, given } = person
  const skin = person.skin.color
  const bevel = 0.025 * set.edge * (H / 1.7)
  const heavy = mix(0.86, 1.14, set.chunky)
  const child = clamp((1.6 - H) / 0.5, 0, 1)
  /** A number of the face: what the text says, else a small one from the dice, so that two strangers differ. */
  const says = (path: string, value: number) => (given.includes(`face.${path}`) ? value : dice.between(path, -1, 1))

  /** A block from its middle and its size; a thin one has sharp edges. */
  const block = (at: Vec3, size: Vec3, color: string, extra: More = {}): BoxForm => {
    const least = Math.min(...size, ...(extra.top ?? []))
    const round = least < 0.018 * H ? 0 : Math.min(bevel, 0.42 * least)
    return { kind: 'box', at, size, color, ...(round > 0 && { round, steps: STEPS }), ...extra }
  }
  /** A block from its lower to its upper edge; with `top` it is that large above. */
  const stack = (
    low: number,
    high: number,
    x: number,
    z: number,
    [wide, deep]: Size,
    color: string,
    extra: More = {},
  ) => block([x, (low + high) / 2, z], [wide, Math.max(high - low, 0.004), deep], color, extra)

  // ── Proportions ─────────────────────────────────────────────────────────────

  const told = (['chest', 'waist', 'hip'] as const).some((name) => given.includes(`body.${name}`))
  const stout = told ? 1 : dice.between('stout', 0.88, 1.14)
  const girth = (name: Place) => clamp((stout * body[name]) / (USUAL[person.build][name] * H), 0.72, 1.7)
  const broad = given.includes('body.shoulders') ? clamp(body.shoulders / (0.266 * H), 0.85, 1.2) ** 0.6 : 1
  const slim = H * mix(1, 0.94, child)
  const usual = WIDE[person.build]
  const bare: Record<Place, Size> = {
    chest: [usual.chest * slim * girth('chest') ** 0.6 * broad, 0.142 * H * girth('chest') ** 1.1],
    waist: [usual.waist * slim * girth('waist'), 0.13 * H * girth('waist') ** 1.5],
    hip: [usual.hip * slim * girth('hip'), 0.132 * H * girth('hip') ** 1.1],
  }
  const limb = mix(1, (girth('chest') + girth('hip')) / 2, 0.55) * heavy
  const armThick = 0.056 * H * limb * (person.build === 'woman' ? 0.92 : 1)
  const legThick = Math.min(0.1 * H * limb, bare.hip[0] * 0.47)
  /** Its depth as a share of its width. */
  const legDeep = Math.min(0.104 * H * limb, bare.hip[1] * 0.86) / legThick
  const legs = given.includes('body.inseam')
    ? clamp(body.inseam / (0.45 * H), 0.88, 1.12)
    : dice.between('legs', 0.965, 1.035)
  const hip = mix(0.435, 0.4, child) * H * legs
  const ankle = 0.045 * H
  const knee = (hip + ankle) / 2
  const chunk = H * style.head * mix(0.94, 1.06, set.chunky)
  const headTall = mix(0.178, 0.25, child) * chunk * (1 + 0.04 * says('shape.length', face.shape.length))
  const headWide =
    mix(0.215, 0.29, child) *
    chunk *
    (1 + 0.03 * says('shape.width', face.shape.width) + 0.02 * says('jaw.width', face.jaw.width))
  const headDeep = headWide * (0.86 + 0.02 * says('shape.depth', face.shape.depth))
  const chin = H - headTall
  const shoulder = chin - 0.03 * H
  const crotch = hip - legThick * legDeep * 0.4
  const belt = mix(crotch, shoulder, 0.32)
  const ribs = mix(crotch, shoulder, 0.52)
  const armLong = 0.29 * H * (given.includes('body.arm') ? clamp(body.arm / (0.298 * H), 0.88, 1.12) : 1)
  const hand = 0.069 * H * style.hands * heavy
  const palm = 0.062 * H * style.hands
  const footWide = Math.min(0.092 * H * style.feet * heavy, bare.hip[0] * 0.52)
  const footLong = 0.172 * H * style.feet
  const legX = Math.max(legThick * 0.5 + 0.004 * H, bare.hip[0] * 0.25)
  const neck = 0.09 * H * limb

  // ── What it is made of ──────────────────────────────────────────────────────

  /** How far the clothes stand off, layer by layer: each garment goes over those before it. */
  const off = { chest: 0, waist: 0, hip: 0, arm: 0, shin: 0 }
  /** Around a leg with what is worn: where a hand on the lap lies. */
  let thigh = 2 * legThick * (1 + legDeep)
  const parts: PartDraft[] = []
  const part = (name: string, material: PartDraft['material'], forms: Form[]) => {
    if (forms.length) parts.push({ name, material, forms })
  }
  const trousers = wear.find((one) => one.kind === 'trousers')
  const skirt = wear.find((one) => one.kind === 'skirt')
  const dress = wear.find((one) => one.kind === 'dress')
  const shoes = wear.find((one) => one.kind === 'shoes' || one.kind === 'boots' || one.kind === 'sandals')
  const tops = wear.filter(
    (one) => one.kind === 'shirt' || one.kind === 'sweater' || one.kind === 'jacket' || one.kind === 'coat',
  )
  const lowerSkirt = skirt ?? dress
  const skirtEnd = Math.min(mix(hip, ankle, lowerSkirt?.length ?? 0), crotch - 0.03 * H)
  /** A covered knee must not poke through the cloth. */
  const veiled = lowerSkirt !== undefined && lowerSkirt.length > 0.5

  /** An arm or a sleeve down to a share of the arm, 0.5 the elbow, `out` thicker than the arm. */
  function sleeve(to: number, out: number, color: string): Form[] {
    const thick = armThick + 2 * out
    const wrist: Size = [thick * 1.12, thick * 1.16]
    const upper = Math.min(to, 0.5) * armLong + (to > 0.5 ? thick * 0.45 : 0)
    return [
      stack(-upper, thick * 0.42, 0, 0, [thick, thick * 1.06], color, { base: 'left_arm', both: true }),
      ...(to > 0.52
        ? [
            stack(-(to - 0.5) * armLong, thick * 0.5, 0, 0, wrist, color, {
              base: 'left_elbow',
              both: true,
              top: [thick * 1.06, thick * 1.1],
            }),
          ]
        : []),
    ]
  }
  /** A leg, bare or in trousers, down to a share of it. */
  function leg(to: number, out: number, flare: number, color: string): Form[] {
    const thick = legThick + 2 * out
    // Two legs side by side have a little air between them.
    const wide = Math.min(thick, 2 * legX - 0.004 * H)
    const end = mix(hip, ankle, to)
    const upper = stack(
      to > 0.52 ? knee - thick * (veiled ? 0 : 0.42) : end,
      // Under a skirt or dress it begins lower: who sits would show its upper end.
      hip + (lowerSkirt ? -Math.min(0.09 * H, 0.6 * (hip - skirtEnd)) : thick * 0.4),
      legX,
      0,
      [wide, thick * legDeep],
      color,
      {
        ...{ on: 'left_leg', both: true },
      },
    )
    if (to <= 0.52) return [upper]
    const hem = thick * mix(1.06, 1.45, flare)
    const outside = (hem - thick) * 0.3
    const lower = stack(
      ...([end, knee + thick * (veiled ? 0.1 : 0.45), legX + outside, 0] as const),
      ...([[Math.min(hem, wide + 2 * outside), hem * legDeep], color] as const),
      { on: 'left_knee', both: true, top: [Math.min(thick * 1.06, wide), thick * 1.06 * legDeep] },
    )
    return [upper, lower]
  }
  const heel = -0.045 * H
  const toe = heel + footLong
  /** A foot or a shoe of two blocks, so that it rolls over the toes. */
  function foot(low: number, high: number, out: number, color: string): Form[] {
    const ball = heel + footLong * 0.68
    const tall = high - low
    return [
      block(
        [legX, (low + high) / 2, (heel + ball) / 2 + 0.004 * H],
        [footWide + 2 * out, tall, ball - heel + 0.012 * H + 2 * out],
        color,
        {
          ...{ on: 'left_foot', both: true },
        },
      ),
      block(
        [legX, low + 0.4 * tall, (ball + toe) / 2 + out],
        [footWide * 0.99 + 2 * out, 0.8 * tall, toe - ball],
        color,
        {
          ...{ on: 'left_toe_base', both: true },
        },
      ),
    ]
  }

  // ── The body ────────────────────────────────────────────────────────────────

  const closed = tops.filter((one) => !((one.kind === 'jacket' || one.kind === 'coat') && one.open))
  const finger = (joint: 'ring_1' | 'index_1' | 'thumb_2', long: number, wide: number, deep: number) =>
    stack(-palm * long, palm * 0.12, 0, 0, [hand * wide, hand * deep], skin, { base: `left_hand_${joint}`, both: true })
  const ear = 0.05 * H * style.head * (1 + 0.12 * says('ears.size', face.ears.size))
  const headY = H - headTall / 2
  part('skin', 'skin', [
    stack(shoulder - 0.02 * H, chin + 0.02 * H, 0, -0.004 * H, [neck, 0.95 * neck], dark(skin, 0.06), { on: 'neck' }),
    ...(closed.length || dress
      ? []
      : [
          stack(ribs - 0.01 * H, shoulder, 0, 0, between2(bare.chest, bare.waist, 0.4), skin, {
            on: 'spine_3',
            top: bare.chest,
          }),
        ]),
    ...(closed.some((one) => one.length >= 0.4) || dress
      ? []
      : [stack(belt - 0.02 * H, ribs + 0.02 * H, 0, 0, bare.waist, skin, { on: 'spine_1' })]),
    ...(trousers || lowerSkirt ? [] : [stack(crotch, belt, 0, 0, bare.hip, skin, { on: 'hips' })]),
    ...sleeve(0.97, 0, skin),
    ...(trousers && trousers.length > 0.97 ? [] : leg(1, 0, 0, skin)),
    // A hand: the palm, fingers as one block with the first one apart, a thumb.
    stack(-palm, 0.008 * H, 0, 0, [hand * 0.72, hand * 1.16], skin, { base: 'left_hand', both: true }),
    ...[finger('ring_1', 0.82, 0.6, 0.68), finger('index_1', 0.86, 0.56, 0.36), finger('thumb_2', 0.75, 0.42, 0.36)],
    ...(shoes && shoes.kind !== 'sandals' ? [] : foot(0, 0.05 * H, 0, skin)),
    block(
      [headWide / 2 + 0.006 * H, headY - headTall * 0.06, -0.004 * H],
      [0.02 * H, ear, ear * 0.7],
      dark(skin, 0.04),
      {
        ...{ on: 'head', both: true },
      },
    ),
  ])

  // Something decent for somebody without clothes.
  if (!trousers && !lowerSkirt) {
    const plain = '#8d97a3'
    part('underwear', 'cloth', [
      stack(crotch - 0.004 * H, belt - 0.02 * H, 0, 0, more(bare.hip, 0.008 * H), plain, { on: 'hips' }),
      ...leg(0.2, 0.004 * H, 0, plain),
      ...(tops.length || dress || person.build === 'man'
        ? []
        : [stack(ribs, shoulder - 0.05 * H, 0, 0, more(bare.chest, 0.008 * H), plain, { on: 'spine_3' })]),
    ])
    off.hip = 0.004 * H
  }

  // ── Clothes: shirts are tucked in, sweaters and jackets hang over trousers and skirts ──

  for (const one of tops) if (one.kind === 'shirt') top(one)
  if (trousers) {
    const step = (0.004 + 0.01 * trousers.fit) * H
    const size = more(bare.hip, 2 * (off.hip + step))
    part('trousers', 'cloth', [
      stack(crotch - 0.003 * H, belt + 0.004 * H, 0, 0, size, trousers.color, { on: 'hips' }),
      ...leg(clamp(trousers.length, 0.12, 0.98), step, trousers.flare, trousers.color),
      ...(set.trim
        ? [
            stack(belt - 0.016 * H, belt + 0.01 * H, 0, 0, more(size, 0.006 * H), dark(trousers.color, 0.3), {
              on: 'hips',
            }),
          ]
        : []),
    ])
    off.hip += step
    off.shin = step
    thigh += 8 * step
  }
  if (skirt) {
    off.hip += (0.004 + 0.008 * skirt.fit) * H
    const size = more(bare.hip, 2 * off.hip)
    const end = skirtEnd
    /** It widens from the hip joints down. */
    const at = (y: number): Size => {
      const grow = 1 + ((0.6 + 1.5 * skirt.flare) * Math.max(0, hip - y)) / H
      return [size[0] * grow, size[1] * grow]
    }
    // Tiers, each a little wider at its lower edge than the next one begins. One edge is at the knee: there it bends.
    const over = Math.max(1, Math.round((hip - Math.max(end, knee)) / (0.09 * H)))
    const under = end < knee - 0.02 * H ? Math.max(1, Math.round((knee - end) / (0.09 * H))) : 0
    const edges = [
      belt,
      ...Array.from({ length: over }, (_, i) => mix(hip, under ? knee : end, i / over)),
      ...Array.from({ length: under + 1 }, (_, i) => (under ? mix(knee, end, i / under) : end)),
    ]
    const tiers = edges.slice(1).map((low, i) =>
      stack(low, edges[i]!, 0, 0, more(at(low), 0.006 * H), i % 2 ? dark(skirt.color, 0.08) : skirt.color, {
        // Tiers that meet have sharp edges there: a round one would open a gap when they swing.
        ...{ on: 'cloth', top: at(edges[i]!), round: 0 },
      }),
    )
    part('skirt', 'cloth', [
      ...tiers,
      ...(set.trim
        ? [
            stack(belt - 0.01 * H, belt + 0.012 * H, 0, 0, more(size, 0.006 * H), dark(skirt.color, 0.3), {
              on: 'hips',
            }),
          ]
        : []),
    ])
    thigh = Math.max(thigh, 2.6 * size[1])
  }
  if (dress) {
    const step = (0.005 + 0.008 * dress.fit) * H
    for (const place of ['chest', 'waist', 'hip'] as const) off[place] += step
    const chest = more(bare.chest, 2 * off.chest)
    const waist = more(bare.waist, 2 * off.waist)
    const size = more(bare.hip, 2 * off.hip)
    const end = Math.min(mix(hip, ankle, dress.length), crotch - 0.03 * H)
    const at = (y: number): Size => {
      const grow = 1 + ((0.6 + 1.5 * dress.flare) * Math.max(0, hip - y)) / H
      return [size[0] * grow, size[1] * grow]
    }
    const over = Math.max(1, Math.round((hip - Math.max(end, knee)) / (0.09 * H)))
    const under = end < knee - 0.02 * H ? Math.max(1, Math.round((knee - end) / (0.09 * H))) : 0
    const edges = [
      belt,
      ...Array.from({ length: over }, (_, i) => mix(hip, under ? knee : end, i / over)),
      ...Array.from({ length: under + 1 }, (_, i) => (under ? mix(knee, end, i / under) : end)),
    ]
    const tiers = edges.slice(1).map((low, i) =>
      stack(low, edges[i]!, 0, 0, more(at(low), 0.006 * H), i % 2 ? dark(dress.color, 0.08) : dress.color, {
        ...{ on: 'cloth', top: at(edges[i]!), round: 0 },
      }),
    )
    const arm = off.arm + step * 0.8
    const long = Math.min(dress.sleeves, 0.98)
    const beltTone = dress.belt || (set.trim ? dark(dress.color, 0.25) : '')
    part('dress', 'cloth', [
      stack(ribs - 0.012 * H, shoulder + 0.004 * H, 0, 0, between2(chest, waist, 0.6), dress.color, {
        on: 'spine_3',
        top: chest,
      }),
      stack(belt - 0.02 * H, ribs + 0.02 * H, 0, 0, waist, dress.color, { on: 'spine_1' }),
      ...tiers,
      ...(beltTone
        ? [stack(belt - 0.012 * H, belt + 0.014 * H, 0, 0, more(waist, 0.008 * H), beltTone, { on: 'hips' })]
        : []),
      ...(long > 0.05 ? sleeve(long, arm, dress.color) : []),
      ...neckOf({ ...dress, kind: 'shirt', open: false }, chest, false),
    ])
    off.arm = arm
    thigh = Math.max(thigh, 2.6 * size[1])
  }
  for (const one of tops) if (one.kind !== 'shirt') top(one)
  if (shoes) footwear(shoes)

  function top(one: HeardTop) {
    const { color, kind } = one
    const step = ({ shirt: 0.005, sweater: 0.009, jacket: 0.01, coat: 0.012 }[kind] + 0.009 * one.fit) * H
    const hem =
      kind === 'coat'
        ? mix(hip, ankle + 0.05 * H, one.length)
        : one.length <= 0.5
          ? mix(ribs, hip, one.length * 2)
          : mix(hip, (hip + knee) / 2, one.length * 2 - 1)
    for (const place of ['chest', 'waist', 'hip'] as const) off[place] += step
    const chest = more(bare.chest, 2 * off.chest)
    const hips = more(bare.hip, 2 * off.hip)
    const loose = 0.3 + 0.7 * one.fit
    const own = more(bare.waist, 2 * off.waist)
    let waist: Size = [
      mix(own[0], Math.max(own[0], 0.985 * Math.min(chest[0], hips[0])), loose),
      Math.max(own[1], mix(own[1], 0.985 * chest[1], loose)),
    ]
    // Over the waistband.
    if (kind !== 'shirt' && hem < belt)
      waist = [Math.max(waist[0], 0.985 * hips[0]), Math.max(waist[1], 0.985 * hips[1])]
    const open = (kind === 'jacket' || kind === 'coat') && one.open
    const forms: Form[] = []
    /** One block around the trunk, or a back and two fronts. */
    const slab = (low: number, high: number, [wide, deep]: Size, upper: Size, on: BoxForm['on']) => {
      if (high - low < 0.004) return
      if (!open) return void forms.push(stack(low, high, 0, 0, [wide, deep], color, { on, top: upper }))
      const gap = 0.34 * wide
      forms.push(stack(low, high, 0, -0.35 * deep, [0.9 * wide, 0.3 * deep], color, { on }))
      forms.push(stack(low, high, (wide + gap) / 4, 0, [(wide - gap) / 2, deep], color, { on, both: true }))
    }
    const under = between2(chest, waist, 0.6)
    slab(Math.max(hem, ribs - 0.012 * H), shoulder + 0.004 * H, open ? chest : under, chest, 'spine_3')
    if (hem < ribs) slab(Math.max(hem, belt - 0.02 * H), ribs + 0.02 * H, waist, waist, 'spine_1')
    // What is tucked into a skirt ends at its belt: it would come through where the skirt lies on the lap.
    const tucked = kind === 'shirt' && skirt !== undefined
    if (hem < belt && !tucked) slab(Math.max(hem, crotch - 0.004 * H), belt, hips, hips, 'hips')
    // What hangs lower: jackets hang as a short tail, while long coats bend cleanly at the knee over the legs.
    if (hem < crotch - 0.01 * H && !tucked) {
      if (kind === 'coat') {
        const coatAt = (y: number): Size => {
          const grow = 1 + (0.25 * Math.max(0, hip - y)) / H
          return [hips[0] * grow, hips[1] * grow]
        }
        const over = Math.max(1, Math.round((crotch - Math.max(hem, knee)) / (0.09 * H)))
        const under = hem < knee - 0.02 * H ? Math.max(1, Math.round((knee - hem) / (0.09 * H))) : 0
        const edges = [
          crotch + 0.01 * H,
          ...Array.from({ length: over }, (_, i) => mix(crotch, under ? knee : hem, (i + 1) / over)),
          ...Array.from({ length: under }, (_, i) => mix(knee, hem, (i + 1) / under)),
        ]
        for (let i = 1; i < edges.length; i++) {
          slab(
            edges[i]!,
            edges[i - 1]!,
            more(coatAt(edges[i]!), 0.008 * H),
            more(coatAt(edges[i - 1]!), 0.004 * H),
            'cloth',
          )
        }
      } else {
        slab(hem, crotch + 0.01 * H, more(hips, 0.024 * H), more(hips, 0.004 * H), 'tail')
      }
    }
    const arm = off.arm + step * 0.8
    const long = Math.min(one.sleeves, 0.98)
    if (long > 0.05) forms.push(...sleeve(long, arm, color))
    forms.push(...neckOf(one, chest, open))
    if (set.trim) forms.push(...trimOf(one, { hem, open, arm, long, chest, waist, hips }))
    off.arm = arm
    part(kind, 'cloth', forms)
  }

  function neckOf({ neck: cut, color, kind }: HeardTop, chest: Size, open: boolean): Form[] {
    const high = shoulder + 0.004 * H
    const front = chest[1] / 2
    const on = 'spine_3'
    if (cut === 'crew' || cut === 'boat')
      return [
        stack(
          high - 0.008 * H,
          high + 0.01 * H,
          0,
          0,
          [neck * (cut === 'boat' ? 1.65 : 1.4), neck * 1.35],
          dark(color, 0.16),
          {
            on,
          },
        ),
      ]
    if (cut === 'roll')
      return [
        stack(high - 0.01 * H, chin + 0.012 * H, 0, 0, [neck * 1.28, neck * 1.3], dark(color, 0.08), { on: 'neck' }),
      ]
    if (cut === 'v' || cut === 'scoop' || cut === 'square') {
      if (open) return []
      // What is under it, narrower downwards for V, wider for scoop/square.
      const under = off.chest > 0.016 * H ? dark(color, 0.35) : skin
      const bottomWide = cut === 'v' ? neck * 0.16 : neck * 0.9
      return [
        stack(high - 0.066 * H, high, 0, front, [bottomWide, 0.007 * H], under, { on, top: [neck * 1.15, 0.007 * H] }),
      ]
    }
    const tone = kind === 'jacket' || kind === 'coat' ? dark(color, 0.18) : light(color, 0.18)
    return [
      stack(high - 0.008 * H, high + 0.022 * H, 0, -neck * 0.62, [neck * 1.45, 0.02 * H], tone, { on }),
      block([neck * 0.5, high - 0.006 * H, front - 0.002 * H], [neck * 0.62, 0.032 * H, 0.016 * H], tone, {
        on,
        both: true,
        turn: [0, 0, 24],
      }),
    ]
  }

  interface Cut {
    hem: number
    open: boolean
    arm: number
    long: number
    chest: Size
    waist: Size
    hips: Size
  }
  /** Bands, buttons and pockets. */
  function trimOf({ kind, color, neck: cut }: HeardTop, { hem, open, arm, long, chest, waist, hips }: Cut): Form[] {
    const trim = dark(color, 0.18)
    const front = chest[1] / 2
    const high = shoulder + 0.004 * H
    const button = (t: number, size: number, tone: string) =>
      block([0, mix(high, ribs, t), front - 0.001 * H], [size, size, 0.014 * H], tone, { on: 'spine_3' })
    const cuff = (): Form[] => {
      const thick = (armThick + 2 * arm) * 1.12 + 0.008 * H
      const end = -(long - 0.5) * armLong
      return long > 0.75
        ? [
            stack(end - 0.003 * H, end + 0.024 * H, 0, 0, [thick, thick * 1.04], trim, {
              base: 'left_elbow',
              both: true,
            }),
          ]
        : []
    }
    if (kind === 'shirt')
      return cut === 'collar' ? [0.24, 0.5, 0.76].map((t) => button(t, 0.013 * H, light(color, 0.55))) : []
    if (kind === 'sweater') {
      const [size, on] =
        hem < belt
          ? ([hips, 'hips'] as const)
          : hem < ribs
            ? ([waist, 'spine_1'] as const)
            : ([chest, 'spine_3'] as const)
      const band =
        hem > crotch - 0.01 * H
          ? [stack(hem - 0.006 * H, hem + 0.022 * H, 0, 0, more(size, 0.008 * H), trim, { on })]
          : []
      return [...cuff(), ...band]
    }
    const pocket: Vec3 = [hips[0] * 0.33, mix(crotch, belt, 0.55), hips[1] / 2]
    return [
      ...cuff(),
      ...(hem < belt ? [block(pocket, [hips[0] * 0.22, 0.036 * H, 0.012 * H], trim, { on: 'hips', both: true })] : []),
      ...(open
        ? []
        : [
            stack(Math.max(hem, ribs) + 0.004 * H, high - 0.03 * H, 0, front - 0.004 * H, [0.03 * H, 0.014 * H], trim, {
              on: 'spine_3',
            }),
            ...[0.35, 0.65, 0.95].map((t) => button(t, 0.017 * H, light(color, 0.45))),
          ]),
    ]
  }

  function footwear({ kind, color, soleColor, soleHeight, shaft }: HeardShoes) {
    const out = 0.004 * H
    if (kind === 'sandals') {
      const strap = (t: number) =>
        block([legX, 0.026 * H, mix(heel, toe, t)], [footWide + 0.01 * H, 0.056 * H, 0.02 * H], color, {
          on: 'left_foot',
          both: true,
        })
      part(kind, 'leather', [strap(0.36), strap(0.6)])
    } else {
      const forms = foot(0, 0.054 * H, out, color)
      if (kind === 'boots') {
        const up = mix(ankle, knee, clamp(0.25 + 0.6 * shaft, 0, 0.9))
        const thick = (legThick + 2 * off.shin) * 1.06 + 0.008 * H
        const [inner, outer] = [0.001 * H, legX + thick / 2 + 0.002 * H]
        const wide: Size = [outer - inner, thick * legDeep]
        const tube = (low: number, high: number, size: Size, tone: string, upper = size) =>
          stack(low, high, (inner + outer) / 2, 0, size, tone, { on: 'left_knee', both: true, top: upper })
        // Narrower at the ankle.
        forms.push(tube(0.03 * H, up, [wide[0] * 0.94, wide[1] * 0.9], color, wide))
        if (set.trim) forms.push(tube(up - 0.02 * H, up + 0.004 * H, more(wide, 0.004 * H), dark(color, 0.25)))
      } else if (set.trim) {
        const lace: Vec3 = [legX, 0.056 * H, mix(heel, toe, 0.52)]
        forms.push(
          block(lace, [footWide * 0.6, 0.012 * H, 0.04 * H], light(color, 0.6), { on: 'left_foot', both: true }),
        )
      }
      part(kind, 'leather', forms)
    }
    part('soles', 'leather', foot(-Math.max(soleHeight, 0.008), 0.004 * H, out + 0.003 * H, soleColor))
  }

  part('hair', 'hair', hairOf())

  /** Hair, all of it blocks on the head. */
  function hairOf(): Form[] {
    const { color, length: long, volume } = hair
    const [w, d] = [headWide, headDeep]
    const thick = (0.012 + 0.022 * volume) * H * style.head
    const side = { left: 1, middle: 0, right: -1 }[hair.part]
    const forms: Form[] = []
    const add = (at: Vec3, size: Vec3, tone = color, extra: More = {}) =>
      forms.push(block(at, size, tone, { on: 'head', ...extra }))
    /** A height on the head: 1 the crown, -1 the chin. */
    const y = (high: number) => headY + (high * headTall) / 2
    /** A lid, a band over the temples, a back and two sides that come down to a height. */
    const shell = (t: number, back: number, sides: number, reach = 0.62, tone = color) => {
      const wide = w + 1.6 * t
      add([0, H + t * 0.4 - 0.004 * H, 0], [wide, t * 0.8 + 0.014 * H, d + 1.5 * t], tone)
      forms.push(stack(y(0.74), H, w / 2 + t * 0.28, d * 0.1, [t, d * 0.8 + t], tone, { on: 'head', both: true }))
      forms.push(stack(y(back), H - 0.002 * H, 0, -d / 2 - t * 0.2, [wide - 0.002 * H, t * 1.2], tone, { on: 'head' }))
      const behind = (-d * (1 - reach)) / 2 - t * 0.3
      forms.push(
        stack(y(sides), H - 0.001 * H, w / 2 + t * 0.3, behind, [t, d * reach + t * 0.4], tone, {
          on: 'head',
          both: true,
        }),
      )
    }
    /** A block over the forehead; the text says nothing about it, so its length is a matter of dice. */
    const cut = dice.between('fringe', -0.08, 0.08)
    const fringe = (x: number, wide: number, down: number) =>
      forms.push(
        stack(y(down + cut), H + thick * 0.7, x, d / 2 + thick * 0.2, [wide, thick * 1.15], color, { on: 'head' }),
      )
    const s = side || 1

    switch (hair.style) {
      case 'bald':
        return []
      case 'buzz': {
        const stubble = blend(color, skin, 0.2)
        shell(0.006 * H, -0.1, 0.3, 0.62, stubble)
        forms.push(stack(y(0.8), H, 0, d / 2, [w * 0.86, 0.007 * H], stubble, { on: 'head' }))
        break
      }
      case 'crop': {
        shell(thick, -0.25, 0.25)
        // The tuft on top and the step in the fringe lie where the dice say.
        const to = dice.pick('tuft side', [-1, 1])
        const share = dice.between('tuft', 0.5, 0.85)
        fringe(-to * w * 0.45 * (1 - share), w * 0.9 * share, 0.76 - 0.16 * long)
        fringe(to * w * 0.45 * share, w * 0.9 * (1 - share), 0.88 - 0.16 * long)
        const front = d * dice.between('tuft front', 0, 0.16)
        const tuft: Vec3 = [w * share, thick * 1.1, d * 0.68]
        add([(-to * w * (1 - share)) / 2, H + thick * 1.2, front], tuft, light(color, 0.05))
        break
      }
      case 'side':
        shell(thick, -0.3, 0.1)
        add([-s * w * 0.12, H + thick * 1.35, d * 0.1], [w * 0.78, thick * 1.3, d * 0.86], light(color, 0.05))
        fringe(-s * w * 0.18, w * 0.6, 0.66 - 0.1 * long)
        fringe(s * w * 0.32, w * 0.34, 0.84)
        break
      case 'bob': {
        const end = -0.8 - 0.3 * long
        shell(thick, end, end, 0.8)
        // It gets wider to its ends.
        forms.push(
          stack(
            y(end - 0.03),
            y(end + 0.6),
            w / 2 + thick * 0.55,
            -d * 0.12,
            [thick * 1.5, d * 0.88],
            light(color, 0.04),
            {
              ...{ on: 'head', both: true, top: [thick * 0.9, d * 0.8] },
            },
          ),
        )
        fringe(-s * w * 0.17, w * 0.64, 0.58)
        fringe(s * w * 0.33, w * 0.33, 0.7)
        break
      }
      case 'long': {
        shell(thick, -1.1, -1.12, 0.9)
        fringe(w * (0.29 + 0.1 * side), w * (0.4 - 0.18 * side), 0.62)
        fringe(-w * (0.29 - 0.1 * side), w * (0.4 + 0.18 * side), 0.62)
        const on = { head: 0.5, spine_3: 0.5 }
        // A lock over each shoulder, and the back as one block that narrows.
        if (long > 0.35) {
          const front = bare.chest[1] / 2 + off.chest + 0.012 * H
          const low = mix(chin, ribs, long * 0.8)
          forms.push(
            stack(low, chin + 0.05 * H, w / 2 + thick * 0.25, front, [thick * 1.6, 0.04 * H], color, {
              on,
              both: true,
            }),
          )
        }
        const end = mix(chin - 0.05 * H, ribs, long)
        const behind = Math.min(-d / 2 - thick * 0.4, -bare.chest[1] / 2 - off.chest - 0.4 * thick)
        forms.push(
          stack(end, chin + 0.02 * H, 0, behind, [w * 0.8, thick * 1.5], dark(color, 0.06), {
            on,
            top: [w * 0.96, thick * 1.5],
          }),
        )
        break
      }
      case 'bun': {
        shell(thick * 0.7, -0.5, 0)
        fringe(w * 0.25, w * 0.46, 0.8)
        fringe(-w * 0.25, w * 0.46, 0.74)
        const size = (0.07 + 0.035 * volume + 0.02 * long) * H * style.head
        add([0, H + size * 0.42, -d * 0.28], [size, size * 0.9, size], light(color, 0.05))
        break
      }
      case 'ponytail': {
        shell(thick * 0.7, -0.45, 0)
        fringe(-w * 0.2, w * 0.58, 0.68)
        fringe(w * 0.3, w * 0.38, 0.74)
        const size = (0.05 + 0.03 * volume) * H * style.head
        const back = -d / 2 - thick * 0.6
        add([0, y(0.72), back - size * 0.25], [size * 0.8, size * 0.8, size * 0.7], '#e0b23c')
        for (let i = 0; i < 2 + Math.round(2 * long); i++) {
          const block: Vec3 = [size * (1.25 - 0.14 * i), size * 1.05, size * (1.1 - 0.12 * i)]
          const at: Vec3 = [0, y(0.66) - size * 0.95 * i, back - size * (0.75 + 0.12 * i)]
          add(at, block, i % 2 ? dark(color, 0.07) : color, i > 1 ? { on: { head: 0.7, spine_3: 0.3 } } : {})
        }
        break
      }
      case 'curls': {
        shell(thick * 0.5, -0.4, 0.1)
        const size = (0.05 + 0.03 * volume) * H * style.head
        const tones = [light(color, 0.07), color, dark(color, 0.1)]
        let i = 0
        const lump = (x: number, high: number, z: number) => {
          const k = size * dice.between(`curl ${i}`, 0.85, 1.25)
          add([x, high, z], [k, k, k], tones[i % 3], {
            turn: [0, dice.between(`curl turn ${i}`, -20, 20), 0],
            steps: 1,
          })
          i++
        }
        for (const x of [-0.42, -0.14, 0.14, 0.42]) for (const z of [-0.4, 0, 0.42]) lump(x * w, H + size * 0.2, z * d)
        const beside = [
          [0.6, 0.1],
          [0.55, -0.35],
          [0.05, -0.3],
          [-0.35 - 0.5 * long, -0.35],
        ] as const
        for (const sign of [-1, 1]) for (const [high, z] of beside) lump(sign * (w / 2 + size * 0.15), y(high), z * d)
        for (const x of [-0.28, 0, 0.28])
          for (const high of [0.5, 0, -0.4 - 0.5 * long]) lump(x * w, y(high), -d / 2 - size * 0.15)
      }
    }
    return forms
  }

  // ── The face: rectangles, and a block for a nose ────────────────────────────

  const unit = headTall / 2
  const front = headDeep / 2
  const large = style.eyes * (1 + 0.07 * says('eyes.size', face.eyes.size))
  const eyeX = Math.min(0.44 + 0.03 * says('eyes.apart', face.eyes.apart), headWide / headTall - 0.2 * large)
  const eyeY = -0.04
  const nose: Vec3 = [
    (0.2 + 0.035 * says('nose.width', face.nose.width)) * unit,
    (0.24 + 0.05 * says('nose.length', face.nose.length)) * unit,
    (0.2 + 0.04 * says('nose.depth', face.nose.depth)) * unit,
  ]
  const cheek = (0.13 + 0.015 * says('cheeks.full', face.cheeks.full)) * unit
  const blush = blend(skin, '#d8443c', 0.06 + 0.3 * person.skin.blush)
  part('face', 'skin', [
    block([0, headY - 0.27 * unit, front + 0.05 * unit], nose, dark(skin, 0.09), {
      on: 'head',
      round: Math.min(bevel, 0.06 * unit),
      steps: STEPS,
    }),
    ...(person.skin.blush > 0.15
      ? [
          block(
            [0.78 * (headWide / headTall) * unit, headY - 0.42 * unit, front - 0.0035 * H],
            [cheek * 1.5, cheek, 0.008 * H],
            blush,
            {
              // On the left cheek; `both` gives the right one its own shape.
              ...{ on: 'head', both: true, moves: { lip_corner_puller_l: { by: [0, 0.07 * unit, 0] } } },
            },
          ),
        ]
      : []),
  ])
  const tall = 0.36 * large
  /** The upper lid hangs lower on somebody tired. */
  const slope = { tired: -0.1, calm: 0, proud: 0.03, lively: 0.04 }[person.manner]
  const drawn: FaceDraft = {
    eyes: {
      ...{ at: [eyeX, eyeY], size: [0.38 * large, tall], tilt: 0.04 * face.eyes.tilt + slope, square: true },
      ...{ white: '#fbf8f1', color: dark(face.eyes.color, 0.5), lids: dark(skin, 0.14), lash: dark(skin, 0.45) },
    },
    brows: {
      at: [eyeX, eyeY + tall / 2 + 0.15 + 0.025 * says('brows.height', face.brows.height)],
      size: [0.42, 0.1 + 0.02 * says('brows.thick', face.brows.thick)],
      ...{
        tilt: slope,
        color: given.includes('face.brows.color') ? face.brows.color : dark(hair.color, 0.15),
        square: true,
      },
    },
    mouth: {
      ...{ y: -0.62, wide: 0.6 + 0.05 * says('mouth.width', face.mouth.width), square: true },
      ...{ lips: 0.04 + 0.009 * says('mouth.full', face.mouth.full), color: face.mouth.color },
      ...{ inside: '#4a1520', teeth: '#f6f1e8', tongue: '#c8616a' },
    },
  }

  return {
    ...{ id: 'blocks-2', height: H, sole: shoes ? Math.max(shoes.soleHeight, 0.008) : 0 },
    bones: {
      ...{ hip, hipWidth: 2 * legX, shoulder, ankle, arm: armLong, hand: palm, foot: footLong * 0.6 },
      shoulderWidth: bare.chest[0] + 2 * off.chest + armThick + 2 * off.arm + 0.006 * H,
    },
    head: { kind: 'box', wide: headWide, tall: headTall, deep: headDeep, round: bevel * 1.5, color: skin },
    face: drawn,
    measures: { thigh: Math.min(thigh, 2) },
    parts,
  }
}
