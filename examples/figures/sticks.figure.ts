import type {
  Curve,
  Draft,
  FigureDice,
  Form,
  HeardGarment,
  HeardPerson,
  HeardShoes,
  HeardTop,
  JointName,
  LineForm,
  On,
  OptionsOf,
  PartDraft,
  Vec3,
} from 'formfolk'

// Stick figures: one line for each limb and one for the body, a round head, clothes like paper bells around the line. The
// weight of the line is all there is of a build.

export const options = {
  line: { type: 'number', minimum: 0.6, maximum: 1.6, default: 1, description: 'How thick the lines are.' },
  swing: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.5,
    description: 'How far skirts and coats stand off the line of the body.',
  },
  nose: { type: 'boolean', default: true, description: 'A small nose; without it the face is eyes and a mouth.' },
} as const

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const bytes = (color: string) => [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16))
function blend(a: string, b: string, t: number): string {
  const [from, to] = [bytes(a), bytes(b)]
  const mixed = from.map((n, i) => Math.round(lerp(n, to[i]!, t)))
  return `#${mixed.map((n) => n.toString(16).padStart(2, '0')).join('')}`
}
const dark = (color: string, t: number) => blend(color, '#14121a', t)
const light = (color: string, t: number) => blend(color, '#ffffff', t)

/** A line whose weight changes from point to point. */
function stroke(points: readonly Vec3[], weights: readonly number[], color: string, on: On): LineForm {
  const last = weights.length - 1
  return { kind: 'line', points, thick: weights.map((weight, i) => [i / last, weight] as const), color, on }
}

const ARM: readonly JointName[] = ['left_shoulder', 'left_arm', 'left_elbow', 'left_hand']
const LEG: readonly JointName[] = ['hips', 'left_leg', 'left_knee', 'left_foot']
const INK = '#241f2b'
/** Waist and chest of a usual body, as a share of its height. */
const GIRTHS = { person: 1.1, woman: 1.05, man: 1.108 }

export default function figure(person: HeardPerson, dice: FigureDice, set: OptionsOf<typeof options>): Draft {
  const { height: h, body, face, style, hair, given, wear, manner } = person
  const skin = person.skin.color
  /** 1 for a child. */
  const small = clamp((1.55 - h) / 0.45, 0, 1)
  const by = { person: [1, 1], woman: [0.93, 0.94], man: [1.1, 1.06] }[person.build] as [number, number]
  /** A number of the face: what the text says, else a small one from the dice. */
  const dial = (path: string, value: number) => (given.includes(`face.${path}`) ? value : dice.between(path, -0.8, 0.8))

  // ── Proportions ─────────────────────────────────────────────────────────────

  const heavy = clamp(((body.waist + body.chest) / (GIRTHS[person.build] * h)) ** 1.4, 0.75, 1.7)
  const line = 0.0145 * h * set.line * heavy * by[0] * (1 + 0.15 * small)
  const long = dial('shape.length', face.shape.length)
  const tall = (0.19 + 0.055 * small) * h * style.head * (1 + 0.035 * long)
  const wide = tall * (1.02 + 0.05 * dial('shape.width', face.shape.width) - 0.05 * long)
  const deep = tall * 0.94
  const mid = h - tall / 2
  const top = h - tall - 0.04 * h
  const hip = clamp(body.inseam + (0.025 - 0.03 * small) * h, 0.35 * h, 0.56 * h)
  const ankle = 0.034 * h
  const footWide = 0.036 * h * style.feet
  const hipWidth = Math.max(0.042 * h, footWide * 1.1)
  const shoulderWidth = clamp(body.shoulders * 0.29 * by[1], 0.055 * h, 0.12 * h)
  const arm = clamp(body.arm * 1.03, 0.24 * h, 0.4 * h)
  const foot = 0.062 * h * style.feet

  const tops = wear.filter((one) => one.kind === 'shirt' || one.kind === 'sweater' || one.kind === 'jacket')
  const trousers = wear.find((one) => one.kind === 'trousers')
  const skirt = wear.find((one) => one.kind === 'skirt')
  const shoes = wear.find((one) => one.kind === 'shoes' || one.kind === 'boots' || one.kind === 'sandals')
  const parts: PartDraft[] = []

  // ── The lines of the body ───────────────────────────────────────────────────

  /** Only who is stout is thicker in the middle. */
  const belly = 1 + 1.6 * clamp(heavy - 1, 0, 0.6)
  const hand = h * style.hands
  const lines: Form[] = [
    { kind: 'tube', joints: ARM, thick: line, round: true, both: true, color: skin },
    { kind: 'tube', joints: LEG, thick: line * 1.1, round: true, both: true, color: skin },
    {
      ...{
        kind: 'line',
        color: skin,
        points: [{ base: 'hips' }, { base: 'spine_2' }, { base: 'neck' }, { base: 'head' }],
      },
      thick: {
        eased: [
          [0, line * 1.2],
          [0.33, line * 1.2 * belly],
          [0.66, line * 1.15],
          [1, line * 1.1],
        ],
      },
    },
    // A hand is a knob with a thumb.
    {
      kind: 'ball',
      base: 'left_hand',
      at: [0, -0.018 * hand, 0],
      size: [0.026 * hand, 0.042 * hand, 0.034 * hand],
      both: true,
      color: skin,
    },
    {
      kind: 'ball',
      base: 'left_hand',
      at: [0, -0.012 * hand, 0.017 * hand],
      size: [0.013 * h, 0.026 * hand, 0.013 * h],
      turn: [-35, 0, 0],
      both: true,
      color: skin,
    },
  ]
  if (hair.style !== 'bob' && hair.style !== 'long') {
    const ear = tall * (1 + 0.15 * dial('ears.size', face.ears.size))
    lines.push({
      kind: 'ball',
      at: [wide * 0.49, mid - 0.02 * tall, -0.02 * tall],
      size: [0.08 * ear, 0.2 * ear, 0.14 * ear],
      on: 'head',
      both: true,
      color: dark(skin, 0.05),
    })
  }
  if (person.skin.blush > 0.05) {
    const blush = blend(skin, '#d8434a', 0.18 + 0.35 * person.skin.blush)
    lines.push({
      ...{ kind: 'flat', lies: 'face', at: [0.55, -0.22], size: [0.26, 0.17], over: 0.001, both: true, color: blush },
      moves: { lip_corner_puller_l: { by: [0, 0.05, 0] } },
    })
  }

  // ── Feet: a short thick line that lies down ─────────────────────────────────

  const footLong = 0.115 * h * style.feet
  const heel = -0.028 * h * style.feet
  const rolls: On = {
    axis: 'z',
    stops: [
      [foot * 0.75, 'left_foot'],
      [foot * 1.1, 'left_toe_base'],
    ],
  }
  /** How wide and how high it is along the foot, from heel to tip. */
  const LAST = [
    [0, 0.35, 0.45],
    [0.06, 0.75, 0.85],
    [0.2, 0.92, 1],
    [0.5, 0.95, 0.85],
    [0.75, 1.08, 0.72],
    [0.92, 0.85, 0.6],
    [1, 0.4, 0.35],
  ] as const
  const lying = (color: string, grow: number, high: number): Form => ({
    ...{ kind: 'rings', on: rolls, both: true, color, sides: 14 },
    rings: LAST.map(([t, across, up]) => ({
      at: [hipWidth / 2 + 0.012 * h * t, (high * up) / 2, heel + footLong * t],
      ...{ wide: footWide * across * grow, deep: high * up, tip: 90 },
    })),
  })
  const sole = shoes ? clamp(shoes.soleHeight, 0.006, 0.08) : 0
  if (!shoes || shoes.kind === 'sandals') lines.push(lying(skin, 0.85, 0.024 * h))
  parts.push({ name: 'skin', material: 'skin', forms: lines })
  if (shoes) parts.push({ name: 'shoes', material: 'leather', forms: footwear(shoes) })

  function footwear(one: HeardShoes): Form[] {
    const x = hipWidth / 2
    const under: Form = {
      ...{ kind: 'rings', on: rolls, both: true, color: one.soleColor, sides: 16, square: 0.05 },
      rings: [-sole, 0.002].map((y) => ({
        at: [x + 0.006 * h, y, heel + footLong / 2],
        wide: footWide * 1.12,
        deep: footLong * 1.03,
      })),
    }
    if (one.kind === 'sandals') {
      const strap = (t: number): Form => ({
        ...{
          kind: 'box',
          at: [x + 0.012 * h * t, 0.011 * h, heel + footLong * t],
          size: [footWide * 1.05, 0.026 * h, 0.012 * h],
        },
        ...{ round: 0.004 * h, steps: 2, on: t > 0.6 ? 'left_toe_base' : 'left_foot', both: true, color: one.color },
      })
      return [under, strap(0.42), strap(0.72)]
    }
    const shaft = one.kind === 'boots' ? clamp(one.shaft, 0.2, 0.9) : 0.03
    return [
      under,
      lying(one.color, 1.05, 0.036 * h),
      {
        kind: 'tube',
        joints: ['left_foot', 'left_knee'],
        to: shaft,
        thick: [
          [0, line * 1.9],
          [1, line * 2.4],
        ],
        both: true,
        color: one.color,
      },
    ]
  }

  // ── Clothes ─────────────────────────────────────────────────────────────────

  const flare = 0.5 + set.swing
  /** The trunk is not drawn, the line is; it is there for the cloth, and at least 2 cm wide. */
  const slim = Math.max(0.0215, line * 1.3)

  if (trousers) {
    const thick = line * (1.25 + 0.7 * trousers.fit)
    // The way of a leg begins in the middle of the hips: a third of it is not leg.
    const end = 1 / 3 + (2 / 3) * clamp(trousers.length, 0.12, 0.97)
    parts.push({
      ...{ name: 'trousers', material: 'cloth' },
      forms: [
        {
          kind: 'tube',
          joints: LEG,
          to: end,
          thick: [
            [0, thick * 1.1],
            [end, thick * (1 + 0.9 * trousers.flare)],
          ],
          both: true,
          color: trousers.color,
        },
      ],
    })
  }
  if (skirt) {
    const { length, color } = skirt
    const from = hip + 0.055 * h
    const to = lerp(hip - 0.03 * h, ankle, clamp(length, 0.05, 1))
    const hem = (0.05 + 0.05 * skirt.flare + 0.05 * length) * h * flare
    parts.push({
      ...{ name: 'skirt', material: 'cloth' },
      forms: [
        {
          kind: 'cloth',
          from,
          to,
          out: [
            [to, hem],
            [hip - 0.02 * h, 0.03 * h],
            [from, 0.006 * h],
          ],
          color,
        },
        { kind: 'cloth', from: to + 0.012 * h, to: to - 0.001, out: hem + 0.002, color: dark(color, 0.25) },
        { kind: 'cloth', from: from + 0.004 * h, to: from - 0.012 * h, out: 0.009 * h, color: dark(color, 0.25) },
      ],
    })
  }
  tops.forEach((one, i) => parts.push({ name: one.kind, material: 'cloth', forms: topOf(one, i, tops[i - 1]) }))

  function topOf(one: HeardTop, layer: number, under: HeardGarment | undefined): Form[] {
    const { kind, color, fit, length, neck } = one
    const jacket = kind === 'jacket'
    const open = jacket && one.open
    const ribs = lerp(hip, top, 0.4)
    // A shirt as long as usual is tucked in, everything else hangs over.
    const tucked = kind === 'shirt' && length <= 0.55 && (trousers ?? skirt) !== undefined
    const low = length < 0.5 ? lerp(ribs, hip, length * 2) : lerp(hip - 0.012 * h, hip * 0.7, length * 2 - 1)
    const to = tucked ? Math.max(hip + 0.012 * h, lerp(ribs, hip, length * 2)) : low
    const thick = line * (1.2 + 0.25 * layer + 0.45 * fit + (kind === 'sweater' ? 0.1 : 0))
    const end = 1 / 3 + (2 / 3) * clamp(one.sleeves, 0.03, 0.97)
    const off = (0.003 + 0.004 * layer + 0.004 * fit) * h
    const hem = tucked ? off : (0.02 + 0.012 * fit + 0.004 * layer + 0.1 * flare * Math.max(0, length - 0.5)) * h
    const out: Curve =
      kind === 'sweater'
        ? {
            eased: [
              [to, hem * 0.7],
              [to + 0.022 * h, hem * 0.75],
              [to + 0.05 * h, hem],
              [top, off],
            ],
          }
        : [
            [to, hem],
            [Math.max(hip, to + 0.01) + 0.03 * h, lerp(hem, off, 0.5)],
            [top, off],
          ]
    const cuff = dark(color, 0.22)
    const collar: On = { spine_3: 0.6, neck: 0.4 }
    const round = (rows: readonly (readonly [y: number, wide: number])[], tone: string): Form => ({
      ...{ kind: 'rings', on: collar, color: tone, sides: 14 },
      rings: rows.map(([y, across]) => ({ at: [0, top + y * h, 0], wide: line * across, deep: line * across })),
    })
    const button = (t: number): Form => ({
      ...{ kind: 'flat', lies: 'trunk', at: [0, lerp(top, Math.max(to, hip), t)], size: [0.01 * h, 0.01 * h] },
      ...{ out, over: 0.003, color: dark(color, 0.45) },
    })
    const sleeve = { kind: 'tube', joints: ARM, both: true } as const
    const forms: Form[] = [
      // A tail: whoever sits down has its back behind them and its front on their lap.
      {
        kind: 'cloth',
        from: top - 0.002,
        to,
        out,
        color,
        on: 'tail',
        ...(open && { gap: 60 + 90 * clamp(length - 0.4, 0, 0.6) }),
      },
      {
        ...sleeve,
        to: end,
        thick: [
          [0, thick],
          [end, thick * (jacket ? 1.2 : 1.08)],
        ],
        color,
      },
    ]
    if (kind !== 'shirt')
      forms.push({
        ...sleeve,
        from: Math.max(0.34, end - 0.05),
        to: end + 0.005,
        thick: thick * (jacket ? 1.35 : 1.25),
        color: cuff,
      })
    if (neck === 'roll')
      forms.push(
        round(
          [
            [-0.01, 2],
            [0, 2.5],
            [0.018, 2.5],
            [0.026, 1.9],
          ],
          cuff,
        ),
      )
    if (neck === 'collar')
      forms.push(
        round(
          [
            [-0.016, 3.6],
            [0.004, 2.2],
            [0.018, 1.9],
          ],
          light(color, 0.25),
        ),
      )
    if (neck === 'collar' && !open) forms.push(button(0.25), button(0.5), button(0.75))
    if (neck === 'v') {
      const [side, high, tip] = [slim * 0.42, top - 0.004 * h, top - 0.05 * h]
      forms.push({
        kind: 'flat',
        lies: 'trunk',
        out,
        over: 0.002,
        color: under?.color ?? skin,
        corners: [
          [-side, high],
          [side, high],
          [0, tip],
          [0, tip],
        ],
      })
    }
    return forms
  }

  // ── Hair ────────────────────────────────────────────────────────────────────

  const strands = hairOf()
  if (strands.length) parts.push({ name: 'hair', material: 'hair', forms: strands })

  function hairOf(): Form[] {
    const { color, volume } = hair
    const s = hair.part === 'right' ? -1 : 1
    const middle = hair.part === 'middle'
    const thick = 0.05 + 0.12 * volume
    /** The hairline: a peak where the hair parts, low at the sides. */
    const hairline = (peak: number, side: number, ear: number, nape: number): Curve => ({
      eased: [
        [-180, nape],
        [-128, nape],
        [-100, ear],
        [-62, side],
        [middle ? 0 : 28 * s, peak],
        [62, side],
        [100, ear],
        [128, nape],
        [180, nape],
      ],
    })
    const cap = (line: Curve, t: number, hangs?: number): Form => ({
      kind: 'cap',
      line,
      thick: t,
      color,
      ...(hangs !== undefined && { hangs }),
    })
    /** Hair that hangs beside the face from a fringe with a peak. */
    const curtain = (low: number, from: number, side: number, peak: number): Curve => ({
      eased: [
        [-180, low],
        [-from - 14, low],
        [-from, side],
        [middle ? 0 : 20 * s, peak],
        [from, side],
        [from + 14, low],
        [180, low],
      ],
    })

    switch (hair.style) {
      case 'bald':
        return []
      case 'buzz':
        return [cap(hairline(0.66, 0.5, 0.02, -0.6), 0.03)]
      case 'side':
        return [cap(hairline(0.78, 0.42, 0, -0.62), thick)]
      case 'bob':
        return [cap(curtain(-0.55 - 0.5 * hair.length, 48, 0.42, 0.68), thick * 1.2, -0.05)]
      case 'crop': {
        // A few single lines stand up in front, to the side of the parting or as it falls.
        const lean = given.includes('hair.part') ? (middle ? 0 : -s) : dice.between('tuft lean', -1, 1)
        const up = tall * lerp(0.1, 0.3, hair.length)
        const tuft = (turn: number, high: number, share: number): Form => ({
          ...{
            kind: 'line',
            base: { turn, high },
            on: 'head',
            color,
            thick: [
              [0, 0.17 * tall],
              [0.5, 0.13 * tall],
              [1, 0.05 * tall],
            ],
          },
          points: [
            [0, 0, 0],
            [lean * up * 0.25, up * share * 0.6, up * 0.2],
            [lean * up * 0.8, up * share, up * 0.3],
          ],
        })
        const tufts = [
          tuft(0, 0.78, 1),
          tuft(42, 0.8, 0.8),
          tuft(-42, 0.8, 0.8),
          tuft(100, 0.9, 0.7),
          tuft(-100, 0.9, 0.7),
        ]
        return [cap(hairline(0.66, 0.5, 0.05, -0.6), thick * 0.7), ...tufts]
      }
      case 'long': {
        const end = mid - tall * lerp(0.6, 1.7, hair.length)
        const y = (t: number) => lerp(mid, end, t)
        const on: On = {
          axis: 'y',
          stops: [
            [top - 0.04 * h, 'spine_3'],
            [mid - 0.4 * tall, 'head'],
          ],
        }
        // Behind the neck it falls as one sheet, with a few single lines at its end.
        const SHEET = [
          [0, 0.95, 0.4],
          [0.2, 1.1, 0.46],
          [0.4, 1.12, 0.44],
          [0.7, 1.04, 0.32],
          [0.9, 0.95, 0.24],
          [1, 0.9, 0.16],
        ] as const
        const rings = SHEET.map(([t, across, through]) => ({
          at: [0, y(t), -0.3 * tall] as Vec3,
          wide: across * tall,
          deep: through * tall,
        }))
        const ends = Array.from({ length: 6 }, (_, i) => {
          const x = lerp(-0.39, 0.39, i / 5) * tall
          const tip: Vec3 = [x * 1.04, y(1) - (0.1 + 0.05 * (i % 2)) * tall, -0.29 * tall]
          return stroke(
            [[x, y(0.8), -0.3 * tall], [x, y(1), -0.3 * tall], tip],
            [0.15 * tall, 0.17 * tall, 0.07 * tall],
            color,
            on,
          )
        })
        return [
          cap(curtain(-0.75, 56, 0.36, 0.7), thick, -0.02),
          { kind: 'rings', on, sides: 22, color, rings },
          ...ends,
        ]
      }
      case 'bun': {
        const size = tall * (0.32 + 0.16 * volume)
        const at: Vec3 = dice.chance('bun high', 0.5)
          ? [0, mid + 0.56 * tall, -0.2 * tall]
          : [0, mid + 0.2 * tall, -0.6 * tall]
        return [
          cap(hairline(0.7, 0.45, 0, -0.62), thick * 0.6),
          { kind: 'ball', at, size: [size, size * 0.9, size], sides: 20, on: 'head', color },
        ]
      }
      case 'ponytail': {
        // It springs up from the back of the head and falls to one side, so that it is seen from the front too.
        const falls = tall * lerp(0.5, 1.2, hair.length)
        const weight = tall * (0.1 + 0.12 * volume)
        const at = (x: number, y: number, z: number, less = 0): Vec3 => [
          -s * x * tall,
          mid + y * tall - less * falls,
          z * tall,
        ]
        const way = [
          at(0.12, 0.4, -0.3),
          at(0.24, 0.56, -0.42),
          at(0.42, 0.54, -0.52),
          at(0.6, 0.36, -0.56),
          at(0.68, 0.4, -0.55, 0.6),
          at(0.62, 0.4, -0.5, 1),
        ]
        const weights = [0.7, 0.8, 1, 1.1, 1, 0.4].map((share) => share * weight)
        return [cap(hairline(0.7, 0.45, 0, -0.62), thick * 0.6), stroke(way, weights, color, 'head')]
      }
      case 'curls': {
        const size = tall * (0.2 + 0.12 * volume)
        const ROWS = [
          [0.95, 1, 0],
          [0.72, 7, 0],
          [0.4, 9, 58],
          [0.05, 8, 82],
          [-0.3, 6, 100],
        ] as const
        const curls = ROWS.flatMap(([high, n, from]) =>
          Array.from({ length: n }, (_, i): Form => {
            const turn = from ? lerp(from, 360 - from, i / (n - 1)) : (i * 360) / n
            return {
              kind: 'ball',
              base: { turn, high, over: 0.03 * tall },
              size: [size, size, size],
              sides: 10,
              color: i % 2 ? color : dark(color, 0.08),
            }
          }),
        )
        return [cap(hairline(0.62, 0.4, 0, -0.4), 0.06), ...curls]
      }
    }
  }

  // ── The face ────────────────────────────────────────────────────────────────

  // On dark skin the eyes are darker and the mouth is lighter.
  const shade = clamp((0.5 - bytes(skin).reduce((sum, n) => sum + n, 0) / 765) * 5, 0, 1)
  const lips = given.includes('face.mouth.color') ? face.mouth.color : '#8c3040'
  const browColor = given.includes('face.brows.color')
    ? face.brows.color
    : hair.style === 'bald'
      ? dark(skin, 0.6)
      : dark(hair.color, 0.25)
  /** How high the brows rest. */
  const mood = { calm: 0, lively: 0.04, tired: -0.03, proud: 0.05 }[manner]
  const eye = style.eyes * (1 + 0.1 * dial('eyes.size', face.eyes.size))
  const nose = (name: 'width' | 'length' | 'depth') => 1 + 0.2 * dial(`nose.${name}`, face.nose[name])
  const full = 0.018 * dial('cheeks.full', face.cheeks.full) + 0.018 * dial('jaw.width', face.jaw.width)
  return {
    ...{ id: 'sticks-2', height: h, sole },
    bones: {
      ...{ hip, hipWidth, shoulder: top, shoulderWidth, arm, hand: 0.03 * hand, ankle, foot },
      places: { left_shoulder: [0.01 * h, top - 0.008 * h, 0], left_arm: [shoulderWidth / 2, top - 0.03 * h, 0] },
    },
    head: { wide, tall, deep, cheeks: clamp(0.03 + full, -0.04, 0.07), color: skin },
    face: {
      eyes: {
        ...{ at: [0.33 + 0.03 * dial('eyes.apart', face.eyes.apart), 0.02], size: [0.17 * eye, 0.27 * eye] },
        ...{
          tilt: 0.08 * face.eyes.tilt,
          color: blend(shade > 0.5 ? '#0e0b10' : INK, face.eyes.color, 0.3 * (1 - shade)),
          light: '#ffffff',
        },
      },
      brows: {
        at: [0.35, 0.33 + mood + 0.03 * dial('brows.height', face.brows.height)],
        size: [0.3, 0.06 * (1 + 0.25 * dial('brows.thick', face.brows.thick))],
        ...{ tilt: manner === 'tired' ? -0.15 : -0.03, color: browColor },
      },
      ...(set.nose && {
        nose: {
          y: -0.16,
          wide: 0.13 * nose('width'),
          long: 0.15 * nose('length'),
          deep: 0.16 * nose('depth'),
          color: dark(skin, 0.08),
        },
      }),
      mouth: {
        ...{ y: -0.47, wide: 0.55 * (1 + 0.12 * dial('mouth.width', face.mouth.width)) },
        ...{
          lips: 0.024 * (1 + 0.25 * dial('mouth.full', face.mouth.full)),
          color: blend(blend(INK, lips, 0.5), blend(lips, '#f0a090', 0.45), shade),
        },
        ...{ inside: '#3d1219', teeth: '#fbf7ee', tongue: '#d8606a' },
      },
    },
    trunk: {
      ...{ top, bottom: hip - 0.012 * h, deep: 1, round: [line * 0.6, line * 0.6] },
      wide: {
        eased: [
          [hip, slim],
          [lerp(hip, top, 0.38), slim * belly],
          [top, slim * 0.95],
        ],
      },
    },
    parts,
  }
}
