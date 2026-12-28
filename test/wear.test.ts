import { expect, test } from 'bun:test'
import { parse } from 'yaml'
import { type BodyFacts, buildFigure, type Figure, jointsOf, needsModel, posed, POSES } from '../src/figure'
import { growBody } from '../src/figure/build'
import { JOINTS, LIMBS } from '../src/model'
import { EXAMPLES, type Garment, type Person, readPerson, wearOf } from '../src/person'
import { type Cut, layersOf, piecesOf, wear } from '../src/wear'
import { bodyOf, heightOf, jointAt } from '../src/wear/body'
import { cutSheet } from '../src/wear/cut'
import { fallingBody } from '../src/wear/fall'
import type { Sheet } from '../src/wear/sheet'
import { model } from './body'

const { facts } = growBody({}, model)
const body = bodyOf(facts)
/** Clothes are built many times here: a loaded machine needs more than the usual five seconds. */
const SLOW = 120_000
const KINDS = ['shirt', 'sweater', 'jacket', 'trousers', 'skirt', 'shoes', 'boots', 'sandals'] as const

/** A value of the skin at a vertex of a sheet: mixed from the skin vertices that the vertex lies between. */
const at = (sheet: Sheet, of: ArrayLike<number>, vertex: number): number =>
  [0, 1, 2].reduce((sum, k) => sum + sheet.share[vertex * 3 + k]! * of[sheet.skin[vertex * 3 + k]!]!, 0)

/** The triangles of the skin that lie on these limbs only. */
function trianglesOn(bodyFacts: BodyFacts, limbs: string[], keep: (v: number) => boolean = () => true): number[] {
  const { index, limb } = bodyFacts
  const out: number[] = []
  for (let t = 0; t < index.length / 3; t++) {
    const corners = [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!]
    if (corners.every((v) => limbs.includes(LIMBS[limb[v]!]!) && keep(v))) out.push(t)
  }
  return out
}

test(
  'the order of the list holds, with shoes first, sweaters and jackets over trousers, and shirts tucked in',
  () => {
    const list: Garment[] = [{ kind: 'sweater' }, { kind: 'shirt' }, { kind: 'trousers' }, { kind: 'boots' }]
    expect(layersOf(list).map(({ garment, tucked }) => [garment.kind, tucked])).toEqual([
      ['boots', false],
      ['shirt', true],
      ['trousers', false],
      ['sweater', false],
    ])
    // A shirt that is listed after the skirt hangs over it.
    expect(layersOf([{ kind: 'skirt' }, { kind: 'shirt' }]).map(({ tucked }) => tucked)).toEqual([false, false])
  },
  SLOW,
)

test(
  'every kind is pieces of plain data',
  () => {
    for (const kind of KINDS) {
      const pieces = piecesOf({ kind }, facts)
      expect(pieces.length).toBeGreaterThan(0)
      expect(JSON.parse(JSON.stringify(pieces))).toEqual(pieces)
    }
    // Fields of the format are fields of the pieces: an open jacket leaves a gap in front, a long one hangs.
    const closed = piecesOf({ kind: 'jacket', length: 0.9 }, facts)[0] as Cut
    const open = piecesOf({ kind: 'jacket', open: true, length: 0.9 }, facts)[0] as Cut
    expect(closed.from[0]!.around).toBeUndefined()
    expect(open.from[0]!.around).toBeDefined()
    expect(closed.hang!.length).toBeGreaterThan(0)
    expect(piecesOf({ kind: 'jacket', length: 0.2 }, facts)[0]).not.toHaveProperty('hang')
  },
  SLOW,
)

test(
  'cloth is cut at the exact value',
  () => {
    const piece: Cut = {
      type: 'cut',
      color: '#808080',
      from: [{ limb: 'arm', side: 'left', along: [0.2, 0.6] }],
      out: 0.004,
      rim: 0.004,
    }
    const { sheet } = cutSheet(body, piece, new Float32Array(body.count))
    const count = sheet.positions.length / 3
    let least = Infinity
    let most = -Infinity
    for (let v = 0; v < count; v++) {
      const along = at(sheet, facts.along, v)
      least = Math.min(least, along)
      most = Math.max(most, along)
      for (let k = 0; k < 3; k++) expect(LIMBS[facts.limb[sheet.skin[v * 3 + k]!]!]).toBe('arm_left')
    }
    expect(least).toBeCloseTo(0.2, 5)
    expect(most).toBeCloseTo(0.6, 5)
    // The hem of shorts is a line around each leg at one value, not the nearest row of the skin's vertices.
    const [shorts] = piecesOf({ kind: 'trousers', length: 0.25 }, facts) as [Cut]
    const end = shorts.from[1]!.along![1]
    const legs = cutSheet(body, shorts, new Float32Array(body.count)).sheet
    const leg = LIMBS.indexOf('leg_left')
    let far = -Infinity
    let onHem = 0
    for (let v = 0; v < legs.positions.length / 3; v++) {
      if ([0, 1, 2].some((k) => legs.share[v * 3 + k]! > 0 && facts.limb[legs.skin[v * 3 + k]!] !== leg)) continue
      const along = at(legs, facts.along, v)
      far = Math.max(far, along)
      if (Math.abs(along - end) < 1e-5) onHem++
    }
    expect(far).toBeCloseTo(end, 5)
    expect(onHem).toBeGreaterThan(20)
  },
  SLOW,
)

test(
  'cloth lies over the skin and over what is worn under it',
  () => {
    const under = new Float32Array(body.count)
    const piece: Cut = { type: 'cut', color: '#808080', from: [{ limb: 'torso', level: [0.3, 0.6] }], out: 0.004 }
    const first = cutSheet(body, piece, under)
    const inside = [...first.reach].flatMap((reach, v) => (reach > 0 ? [v] : []))
    expect(inside.length).toBeGreaterThan(200)
    for (const v of inside) expect(first.reach[v]!).toBeCloseTo(0.004, 6)
    const second = cutSheet(body, { ...piece, out: 0.001 }, first.reach)
    for (const v of inside) expect(second.reach[v]!).toBeGreaterThanOrEqual(0.004 + 0.003 - 1e-6)
  },
  SLOW,
)

test('a full trouser cuff has a lower edge to cover the shoe opening', () => {
  const piece = piecesOf({ kind: 'trousers', length: 1 }, facts)[0] as Cut
  const under = new Float32Array(body.count)
  const plain = cutSheet(body, piece, under).sheet
  const cuff = cutSheet(body, piece, under, 0.014).sheet
  expect(cuff.positions.length).toBeGreaterThan(plain.positions.length)
  const low = (sheet: Sheet) => Math.min(...sheet.positions.filter((_, i) => i % 3 === 1))
  expect(low(cuff)).toBeLessThan(low(plain) - 0.005)
})

test(
  'every natural example is dressed: parts that move with the skin, on their soles, the same every time',
  () => {
    for (const example of EXAMPLES) {
      const person = readPerson(parse(example.text))
      if (!needsModel(person)) continue
      const figure = buildFigure(person, model)
      const kinds = layersOf(wearOf(person)).map(({ garment }) => garment.kind)
      expect(figure.parts.map((part) => part.name).slice(0, 4 + kinds.length)).toEqual([
        'skin',
        'eyes',
        'teeth',
        'tongue',
        ...kinds,
      ])
      const again = buildFigure(structuredClone(person), model)
      figure.parts.slice(4, 4 + kinds.length).forEach((part, at) => {
        const count = part.positions.length / 3
        expect(count).toBeGreaterThan(100)
        expect(part.index.length % 3).toBe(0)
        expect(Math.max(...part.index)).toBeLessThan(count)
        expect(part.material.doubleSided).toBe(true)
        for (let v = 0; v < count; v++) {
          const four = part.weights.subarray(v * 4, v * 4 + 4)
          if (four[0]! + four[1]! + four[2]! + four[3]! !== 255)
            throw new Error(`${example.name} ${part.name}: ${four}`)
        }
        expect(Math.max(...part.joints)).toBeLessThan(figure.skeleton.skinning.length)
        expect(part.positions.every(Number.isFinite)).toBe(true)
        expect(part.normals.every(Number.isFinite)).toBe(true)
        const same = again.parts[at + 4]!
        expect(Buffer.from(part.positions.buffer).equals(Buffer.from(same.positions.buffer))).toBe(true)
        expect(Buffer.from(part.weights.buffer).equals(Buffer.from(same.weights.buffer))).toBe(true)
        expect(Buffer.from(part.index.buffer).equals(Buffer.from(same.index.buffer))).toBe(true)
      })
      const soles = wearOf(person).flatMap((garment) => ('soleHeight' in garment ? [garment.soleHeight!] : []))
      expect(figure.measures.soleHeight).toBeCloseTo(soles[0] ?? 0.025, 6)
    }
  },
  SLOW,
)

test(
  'closed clothes hide the skin under them, skirts, open jackets and sandals do not',
  () => {
    const hiddenBy = (list: Garment[]) => wear(facts, { wear: list } as Person).hidden!
    const many = (hidden: Uint8Array, triangles: number[]) => triangles.filter((t) => hidden[t]).length
    const thighs = trianglesOn(facts, ['leg_left', 'leg_right'], (v) => facts.along[v]! > 0.25 && facts.along[v]! < 0.8)
    const feet = trianglesOn(facts, ['foot_left', 'foot_right'])
    const chest = trianglesOn(facts, ['torso'], (v) => body.level[v]! > 0.35 && body.level[v]! < 0.55)
    const front = chest.filter((t) => [0, 1, 2].every((k) => facts.around[facts.index[t * 3 + k]!]! < 0.1))
    expect(thighs.length).toBeGreaterThan(500)
    expect(front.length).toBeGreaterThan(20)

    expect(many(hiddenBy([{ kind: 'trousers' }]), thighs)).toBe(thighs.length)
    expect(many(hiddenBy([{ kind: 'trousers', length: 0.2 }]), thighs)).toBeLessThan(thighs.length / 4)
    expect(many(hiddenBy([{ kind: 'skirt', length: 1 }]), thighs)).toBe(0)
    expect(many(hiddenBy([{ kind: 'shirt' }]), chest)).toBe(chest.length)
    expect(many(hiddenBy([{ kind: 'jacket' }]), front)).toBe(front.length)
    const open = hiddenBy([{ kind: 'jacket', open: true }])
    expect(many(open, front)).toBe(0)
    expect(many(open, chest)).toBeGreaterThan(chest.length / 3)
    expect(many(hiddenBy([{ kind: 'shoes' }]), feet)).toBeGreaterThan(feet.length * 0.7)
    expect(many(hiddenBy([{ kind: 'sandals' }]), feet)).toBe(0)
    expect(many(hiddenBy([]), [...thighs, ...feet, ...chest])).toBe(0)

    // What is hidden is gone from the skin, and a shirt under a closed jacket loses what the jacket covers.
    const bare = buildFigure({ wear: [] }, model).parts[0]!.index.length
    const dressed = buildFigure({ wear: [{ kind: 'shirt' }, { kind: 'trousers' }, { kind: 'shoes' }] }, model)
    expect(dressed.parts[0]!.index.length).toBeLessThan(bare * 0.8)
    const alone = wear(facts, { wear: [{ kind: 'shirt', sleeves: 1 }] } as Person).parts[0]!
    const [inner] = wear(facts, { wear: [{ kind: 'shirt', sleeves: 1 }, { kind: 'jacket' }] } as Person).parts
    expect(inner!.name).toBe('shirt')
    expect(inner!.index.length).toBeLessThan(alone.index.length / 2)
  },
  SLOW,
)

test(
  'the fields of the format change the cloth',
  () => {
    const heights = (list: Garment[], name: string) => {
      const part = wear(facts, { wear: list } as Person).parts.find((one) => one.name === name)!
      let low = Infinity
      let high = -Infinity
      let wide = 0
      for (let v = 0; v < part.positions.length / 3; v++) {
        low = Math.min(low, part.positions[v * 3 + 1]!)
        high = Math.max(high, part.positions[v * 3 + 1]!)
        wide = Math.max(wide, Math.abs(part.positions[v * 3]!))
      }
      return { low, high, wide, triangles: part.index.length / 3 }
    }
    const knee = jointAt(facts, 'left_knee')[1]
    expect(heights([{ kind: 'skirt', length: 0.5 }], 'skirt').low).toBeCloseTo(knee, 1)
    expect(heights([{ kind: 'skirt', length: 1 }], 'skirt').low).toBeLessThan(0.2)
    expect(heights([{ kind: 'skirt', length: 0.8, flare: 1 }], 'skirt').wide).toBeGreaterThan(
      heights([{ kind: 'skirt', length: 0.8, flare: 0 }], 'skirt').wide + 0.05,
    )
    expect(heights([{ kind: 'boots', shaft: 1 }], 'boots').high).toBeGreaterThan(
      heights([{ kind: 'boots', shaft: 0.1 }], 'boots').high + 0.2,
    )
    expect(heights([{ kind: 'jacket', length: 1 }], 'jacket').low).toBeLessThan(
      heights([{ kind: 'jacket', length: 0.3 }], 'jacket').low - 0.15,
    )
    expect(heights([{ kind: 'sweater', neck: 'roll' }], 'sweater').high).toBeGreaterThan(
      heights([{ kind: 'sweater', neck: 'v' }], 'sweater').high + 0.02,
    )
    expect(heights([{ kind: 'shirt', sleeves: 1 }], 'shirt').wide).toBeGreaterThan(
      heights([{ kind: 'shirt', sleeves: 0 }], 'shirt').wide + 0.1,
    )
    expect(heights([{ kind: 'trousers', fit: 1 }], 'trousers').wide).toBeGreaterThan(
      heights([{ kind: 'trousers', fit: 0 }], 'trousers').wide + 0.01,
    )
    expect(wear(facts, { wear: [{ kind: 'shoes', soleHeight: 0.04 }] } as Person).lift).toBe(0.04)
    expect(wear(facts, { wear: [] } as Person).lift).toBe(0)
    // A roll neck goes up the neck, where the face shapes move it.
    const roll = wear(facts, { wear: [{ kind: 'sweater', neck: 'roll' }] } as Person).parts[0]!
    expect(roll.moving).toBeGreaterThanOrEqual(0)
    const colors = wear(facts, { wear: [{ kind: 'shirt', color: '#ff0000' }] } as Person).parts[0]!.colors
    expect([...colors.subarray(0, 3)]).toEqual([255, 0, 0])
  },
  SLOW,
)

test(
  'free cloth lies over the leg that pushes it out, and hangs where none does',
  () => {
    const inSkirt = buildFigure({ wear: [{ kind: 'shirt' }, { kind: 'skirt', length: 0.9 }, { kind: 'boots' }] }, model)
    const inCoat = buildFigure({ wear: [{ kind: 'trousers' }, { kind: 'jacket', open: true, length: 1 }] }, model)
    // Only what hangs free brings joints of its own: after the body's 88.
    expect(buildFigure({ wear: [{ kind: 'trousers' }, { kind: 'shoes' }] }, model).skeleton.skinning).toHaveLength(88)
    for (const figure of [inSkirt, inCoat]) {
      expect(figure.skeleton.skinning.slice(0, 88).some((joint) => joint.drape)).toBe(false)
      expect(figure.skeleton.skinning.slice(88).every((joint) => joint.drape)).toBe(true)
      expect(figure.skeleton.skinning.length).toBe(88 + 16)
    }
    const part = (figure: Figure, name: string) => figure.parts.find((one) => one.name === name)!
    const skirt = part(inSkirt, 'skirt')
    const coat = part(inCoat, 'jacket')
    const joint = (places: Float32Array, name: (typeof JOINTS)[number]) => {
      const j = JOINTS.indexOf(name)
      return [places[j * 3]!, places[j * 3 + 1]!, places[j * 3 + 2]!] as const
    }
    /** The least and the most of one axis among the vertices that `keep` takes. */
    const span = (at: Float32Array, axis: number, keep: (v: number) => boolean = () => true) => {
      let low = Infinity
      let high = -Infinity
      for (let v = 0; v < at.length / 3; v++) {
        if (!keep(v)) continue
        low = Math.min(low, at[v * 3 + axis]!)
        high = Math.max(high, at[v * 3 + axis]!)
      }
      return { low, high }
    }

    // As it was grown, nothing moves.
    const grown = posed(inSkirt, skirt, POSES.a(inSkirt))
    for (let i = 0; i < grown.length; i += 7) expect(grown[i]).toBeCloseTo(skirt.positions[i]!, 5)

    // A stride: the skirt is in front of the knee in front and behind the knee behind, one tent over both legs.
    const stride = POSES.stride(inSkirt)
    const places = jointsOf(inSkirt, stride)
    const knees = [joint(places, 'left_knee'), joint(places, 'right_knee')].sort((a, b) => a[2] - b[2])
    const strode = posed(inSkirt, skirt, stride)
    for (const knee of knees) {
      const near = span(strode, 2, (v) => Math.abs(strode[v * 3 + 1]! - knee[1]) < 0.06)
      expect(near.high).toBeGreaterThan(knees[1]![2] + 0.03)
      expect(near.low).toBeLessThan(knees[0]![2] - 0.03)
    }
    expect(knees[1]![2] - knees[0]![2]).toBeGreaterThan(0.2)

    // A squat: a long skirt is as short as the way from hip to heel, it does not go through the floor.
    expect(span(posed(inSkirt, skirt, POSES.squat(inSkirt)), 1).low).toBeGreaterThan(0)

    // Sitting: one sits on a skirt, its back goes forward under the thighs; a coat's tail hangs behind the hips.
    const lowBack = (own: typeof skirt) => {
      const { low } = span(own.positions, 1)
      const { low: back } = span(own.positions, 2, (v) => own.positions[v * 3 + 1]! < low + 0.03)
      return (v: number) => own.positions[v * 3 + 1]! < low + 0.03 && own.positions[v * 3 + 2]! < back + 0.03
    }
    const hipsOf = (figure: Figure) => joint(jointsOf(figure, POSES.sit(figure)), 'left_leg')
    expect(span(posed(inSkirt, skirt, POSES.sit(inSkirt)), 2, lowBack(skirt)).low).toBeGreaterThan(hipsOf(inSkirt)[2])
    const tail = span(posed(inCoat, coat, POSES.sit(inCoat)), 2, lowBack(coat))
    expect(tail.high).toBeLessThan(hipsOf(inCoat)[2] - 0.05)
    const fell = span(posed(inCoat, coat, POSES.sit(inCoat)), 1, lowBack(coat))
    expect(fell.high).toBeLessThan(hipsOf(inCoat)[1])
  },
  SLOW,
)

test(
  'a top falls from the bust to its hem, a tight one follows the body, and a jacket stays over both',
  () => {
    const woman = growBody({ body: { build: 'woman', chest: 1.12, underbust: 0.84, waist: 0.8 } }, model).facts
    /** How far forward the front of a garment is, every two centimetres from the bust down to a shirt's hem. */
    const front = (list: Garment[], name: string) => {
      const { positions } = wear(woman, { wear: list } as Person).parts.find((part) => part.name === name)!
      const rows: number[] = []
      const top = heightOf(bodyOf(woman), 0.32)
      for (let v = 0; v < positions.length; v += 3) {
        const row = Math.floor((top - positions[v + 1]!) / 0.02)
        if (row >= 0 && row < 12 && Math.abs(positions[v]!) < 0.1)
          rows[row] = Math.max(rows[row] ?? -1, positions[v + 2]!)
      }
      return rows
    }
    /** The most that it goes back below what stood out further up. */
    const back = (rows: number[]) =>
      Math.max(...rows.map((z, row) => Math.max(...rows.slice(0, row + 1)) - 0.12 * 0.02 * row - z))
    const usual = front([{ kind: 'shirt' }], 'shirt')
    expect(usual).toHaveLength(12)
    expect(back(usual)).toBeLessThan(0.005)
    expect(back(front([{ kind: 'shirt', fit: 0 }], 'shirt'))).toBeGreaterThan(0.015)
    const over = front([{ kind: 'shirt' }, { kind: 'jacket', fit: 0 }], 'jacket')
    over.forEach((z, row) => expect(z).toBeGreaterThan(usual[row]!))
  },
  SLOW,
)

test(
  'a top that hangs from a large bust does not go out through the thighs: no edge of it is long',
  () => {
    const woman = { build: 'woman', height: 1.65, chest: 1.5, underbust: 0.78, waist: 0.7, hip: 1.05 } as const
    const shirt: Garment = { kind: 'shirt', length: 0.6, fit: 0.5 }
    const { parts } = wear(growBody({ body: woman }, model).facts, { wear: [{ kind: 'trousers' }, shirt] } as Person)
    const { positions, index } = parts.find((part) => part.name === 'shirt')!
    let longest = 0
    for (let i = 0; i < index.length; i++) {
      const [a, b] = [index[i]! * 3, index[i % 3 === 2 ? i - 2 : i + 1]! * 3]
      const [x, y, z] = [0, 1, 2].map((k) => positions[a + k]! - positions[b + k]!) as [number, number, number]
      longest = Math.max(longest, Math.hypot(x, y, z))
    }
    // The skin itself is stretched on this body: the same shirt with `fit: 0` has edges of 17 cm.
    expect(longest).toBeLessThan(0.2)
  },
  SLOW,
)

test('skin keeps its direction around the trunk when it goes out to where cloth falls', () => {
  for (const person of [
    {},
    { body: { build: 'woman', chest: 1.18, underbust: 0.8, waist: 0.72, hip: 1.15 } },
  ] as Person[]) {
    const bare = bodyOf(growBody(person, model).facts)
    const { around } = fallingBody(bare, [{ share: 1 }]).facts
    const turns = around.map((turn, v) => {
      const by = turn - bare.facts.around[v]!
      return Math.abs(by - Math.round(by))
    })
    expect(turns.reduce((most, turn) => Math.max(most, turn), 0)).toBeLessThan(0.05)
  }
})
