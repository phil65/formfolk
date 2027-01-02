import { expect, test } from 'bun:test'
import { checkPerson, type Person, type Problem, readPerson, warningLines } from '../src/person'

const first = (given: unknown) => checkPerson(given)[0]!
const messages = (given: unknown) => checkPerson(given).map(({ message }) => message)

test('nothing is wrong with the average person', () => {
  expect(checkPerson({})).toEqual([])
  expect(checkPerson({ version: 0, seed: 0, body: {}, face: { nose: {} }, wear: [] })).toEqual([])
})

test('what is no person says what one is', () => {
  expect(first(null).message).toMatch(/empty file is no person: write \{\}/)
  expect(first('name: Anna').message).toMatch(/read the YAML first/)
  expect(first([{}]).message).toMatch(/got a list: check several people one by one/)
  expect(first(5).message).toMatch(/fields like body, face, hair and wear, got 5/)
})

test('a color that YAML read as a comment', () => {
  expect(first({ skin: { color: null } })).toEqual({
    message: 'skin.color is empty: in YAML a # starts a comment, write it in quotes, "#d9a07e"',
    severity: 'error',
    path: ['skin', 'color'],
    field: 'color',
  })
})

test('colors in other writings get the one to write', () => {
  const hair = (color: unknown) => first({ hair: { style: 'bob', color } }).message
  expect(hair('navy')).toBe('hair.color: write a color as "#rrggbb", for navy "#2f3e55"')
  expect(hair('Blonde')).toMatch(/for Blonde "#d8b878"/)
  expect(hair('#abc')).toMatch(/with all six digits, "#aabbcc"/)
  expect(hair('d9a07e')).toMatch(/with its #, "#d9a07e"/)
  expect(hair('#D9A07E80')).toMatch(/nothing is see-through: "#d9a07e"/)
  expect(hair('rgb(10, 200, 30)')).toMatch(/"#0ac81e"/)
  expect(hair(123456)).toMatch(/in quotes, got the number 123456/)
  expect(hair('sparkly')).toBe('hair.color: write a color as "#rrggbb", got "sparkly"')
  expect(checkPerson({ hair: { style: 'bob', color: '#D9A07E' } })).toEqual([])
})

test('a word that every object has is none of a table', () => {
  const messages = ['constructor', '__proto__', 'toString'].flatMap((word) =>
    checkPerson({ skin: { color: word }, body: { build: word }, hair: { style: word }, wear: [word, { kind: word }] }),
  )
  expect(messages.length).toBeGreaterThanOrEqual(15)
  for (const { message } of messages) expect(message).not.toMatch(/native code|\[object|undefined/)
})

test('centimetres, millimetres and texts instead of metres', () => {
  expect(first({ body: { height: 168 } }).message).toBe('body.height is 168 m: measures are in metres, write 1.68')
  expect(first({ body: { height: 1680 } }).message).toMatch(/write 1\.68$/)
  expect(first({ body: { waist: 74 } }).message).toMatch(/body\.waist is 74 m.*write 0\.74$/)
  expect(first({ body: { height: '168 cm' } }).message).toMatch(/without quotes or a unit: write 1\.68$/)
  expect(first({ body: { height: '1,68' } }).message).toMatch(/write 1\.68$/)
  expect(first({ wear: [{ kind: 'shoes', soleHeight: 2.5 }] }).message).toMatch(
    /wear\[0\]\.soleHeight is 2\.5 m.*write 0\.025$/,
  )
  expect(first({ body: { height: 5 } }).message).toBe('body.height must be a number from 1 to 2.4 (metres), got 5')
})

test('percentages and words instead of a share or a factor', () => {
  expect(first({ style: { head: 130 } }).message).toBe('style.head is 130: it is a factor, 1 is natural; write 1.3')
  expect(first({ style: { plain: 50 } }).message).toMatch(/goes from 0 to 1, write 0\.5$/)
  expect(first({ hair: { style: 'bob', length: 'long' } }).message).toMatch(/for long write 1$/)
  expect(first({ wear: [{ kind: 'shirt', sleeves: 'short' }] }).message).toMatch(/for short write 0\.35$/)
  expect(first({ wear: [{ kind: 'shirt', fit: 'baggy' }] }).message).toMatch(
    /\(tight: 0, snug: 0\.15, regular: 0\.3, loose: 1\), got "baggy"/,
  )
  expect(first({ wear: [{ kind: 'jacket', open: 'yes' }] }).message).toMatch(/true or false without quotes/)
  expect(first({ face: { nose: { width: 5 } } }).message).toMatch(
    /face\.nose\.width must be a number from -3 to 3 .*got 5$/,
  )
})

test('a misspelt name gets the nearest known one', () => {
  expect(first({ body: { hips: 1 } }).message).toBe('body: no field is called "hips"; did you mean "hip"?')
  expect(first({ hair: { style: 'ponytails' } }).message).toMatch(/there is no "ponytails"; did you mean "ponytail"\?/)
  expect(first({ hair: { style: 'curly' } }).message).toMatch(/did you mean "curls"\?/)
  expect(first({ wear: [{ kind: 'shrt' }] }).message).toMatch(/there is no kind "shrt"; did you mean "shirt"\?/)
  expect(first({ wear: [{ kind: 'shirt', sleves: 1 }] }).message).toBe(
    'wear[0]: no field is called "sleves"; did you mean "sleeves"?',
  )
  expect(first({ manner: 'relaxed' }).message).toMatch(/did you mean "calm"\?/)
  expect(first({ body: { build: 'female' } }).message).toMatch(/did you mean "woman"\?/)
  expect(first({ zzz: 1 }).message).toBe(
    'no field is called "zzz"; there are version, name, seed, look, body, face, style, skin, hair, wear, manner',
  )
})

test('another word for a field gets the field', () => {
  expect(first({ body: { leg: 0.8 } }).message).toMatch(/"leg": the length of a leg is body\.inseam/)
  expect(first({ weight: 80 }).message).toMatch(/not by weight: write waist, chest or hip/)
  expect(first({ gender: 'female' }).message).toMatch(/body: \{ build: woman \}/)
  expect(first({ mood: 'happy' }).message).toMatch(/said in the film/)
  expect(first({ wear: [{ kind: 'tshirt' }] }).message).toBe('wear[0]: there is no kind "tshirt"; write kind: shirt')
  expect(first({ wear: [{ kind: 'Jeans' }] }).message).toMatch(/write kind: trousers$/)
  expect(first({ wear: [{ kind: 'shorts' }] }).message).toMatch(/write kind: trousers, length: 0\.35$/)
  expect(first({ wear: [{ kind: 'shirt', type: 'polo' }] }).message).toMatch(/says what it is with kind/)
})

test('a field in the wrong place gets its place', () => {
  expect(first({ height: 1.7 }).message).toMatch(/"height" here, it is a field of body,/)
  expect(first({ color: '#ffffff' }).message).toMatch(/a field of skin, hair, .* and more/)
  expect(first({ face: { nose: { size: 1 } } }).message).toBe(
    'face.nose: no field is called "size" here, it is a field of face.eyes or face.ears; there are length, width, depth',
  )
  expect(first({ wear: [{ kind: 'trousers', sleeves: 1 }] }).message).toMatch(
    /a field of a shirt, sweater, jacket or coat in wear/,
  )
  expect(first({ wear: [{ kind: 'shirt', open: true }] }).message).toBe(
    'wear[0].open: only a jacket or coat can be worn open, this is a shirt; leave it out',
  )
  expect(first({ wear: [{ kind: 'shoes', shaft: 0.5 }] }).message).toMatch(/only boots have a shaft, this is shoes/)
})

test('a plain value where fields belong', () => {
  expect(first({ hair: 'bob' }).message).toBe('hair has fields of its own: write hair: { style: bob }')
  expect(first({ skin: '#d9a07e' }).message).toBe('skin has fields of its own: write skin: { color: "#d9a07e" }')
  expect(first({ face: { eyes: '#5b7f95' } }).message).toMatch(/write face\.eyes: \{ color: "#5b7f95" \}/)
  expect(first({ body: null }).message).toMatch(/body is empty: give it fields like \{ height: 1\.68, waist: 0\.74 \}/)
  expect(first({ face: { nose: 1 } }).message).toMatch(
    /face\.nose must be fields of its own like \{ width: -0\.5 \}, got 1/,
  )
  // A colour alone is the usual cut in that colour.
  expect(messages({ hair: { color: '#5a3825' } })).toEqual([])
  expect(first({ wear: 'shirt' }).message).toMatch(/wear must be a list, from the inside out/)
  expect(messages({ wear: ['shirt', 'jeans', 7] })).toEqual([
    'wear[0] has fields of its own: write { kind: shirt }',
    'wear[1] has fields of its own: write { kind: trousers }',
    'wear[2] must be a garment like { kind: shirt, color: "#c8553d" }, got 7',
  ])
  expect(first({ wear: [{}] }).message).toMatch(/^wear\[0\] needs a kind: one of "shirt"/)
})

test('what comes later says so, and is no typing error', () => {
  for (const field of ['age', 'beard', 'glasses', 'hat']) {
    expect(first({ [field]: 1 }).message).toMatch(new RegExp(`^"${field}" is not there yet: .*\\. Leave it out$`))
  }
  expect(first({ skin: { freckles: 0.5 } }).message).toMatch(/^skin: "freckles" is not there yet/)
  expect(first({ wear: [{ kind: 'shirt', pattern: 'stripes' }] }).message).toMatch(/"pattern" is not there yet/)
  for (const kind of ['gloves', 'vest']) {
    expect(first({ wear: [{ kind }] }).message).toMatch(
      new RegExp(`^wear\\[0\\]: "${kind}" is not there yet: the kinds so far`),
    )
  }
})

test('garments in the wrong order, or twice', () => {
  expect(messages({ wear: [{ kind: 'jacket' }, { kind: 'shirt' }] })).toEqual([
    'wear goes from the inside out, but the shirt (wear[1]) comes after the jacket (wear[0]): put the shirt first',
  ])
  expect(checkPerson({ wear: [{ kind: 'jacket' }, { kind: 'shirt' }] })[0]!.path).toEqual(['wear', 1])
  expect(messages({ wear: [{ kind: 'trousers' }, { kind: 'trousers' }] })).toEqual([
    'wear has trousers twice (wear[0] and wear[1]): remove one',
  ])
  expect(messages({ wear: [{ kind: 'trousers' }, { kind: 'skirt' }, { kind: 'shoes' }, { kind: 'boots' }] })).toEqual([
    'wear has trousers and a skirt (wear[0] and wear[1]), but only one thing goes on the legs: remove one',
    'wear has shoes and boots (wear[2] and wear[3]), but only one thing goes on the feet: remove one',
  ])
  const layers = ['shirt', 'sweater', 'jacket', 'skirt', 'boots'].map((kind) => ({ kind }))
  expect(checkPerson({ wear: layers })).toEqual([])
  expect(checkPerson({ wear: [{ kind: 'shoes' }, { kind: 'trousers' }, { kind: 'sweater' }] })).toEqual([])
})

test('the version, the seed and the name', () => {
  expect(first({ version: 1 }).message).toBe('version must be 0, or leave it out: people are still a trial, got 1')
  expect(first({ seed: -1 }).message).toMatch(/a whole number like 7/)
  expect(first({ body: { seed: 1.5 } }).message).toMatch(/^body\.seed must be a whole number/)
  expect(first({ name: '' }).message).toMatch(/a text of up to 60 letters/)
  expect(checkPerson({ seed: 0, body: { seed: 3 }, face: { seed: 12 } })).toEqual([])
})

test('measures far from an adult are warnings', () => {
  expect(first({ body: { height: 1.2 } })).toEqual({
    message:
      'body.height 1.2 is below 1.45: the model knows adults only, a child becomes a small adult; with look: puppet a small one looks like a child',
    severity: 'warning',
    kind: 'measure',
    path: ['body', 'height'],
    field: 'height',
  })
  expect(messages({ body: { waist: 0.45, height: 2.2 } })).toEqual([
    "body.height 2.2 is far from an adult's (1.45 to 2.1 m): try 2.1 or less",
    "body.waist 0.45 is far from an adult's (0.55 to 1.5 m): try 0.55 or more",
  ])
  expect(first({ body: { chest: 0.8, underbust: 0.9 } }).message).toMatch(
    /underbust 0\.9 is not below body\.chest 0\.8/,
  )
  expect(first({ body: { height: 1.7, inseam: 0.96 } }).message).toMatch(
    /legs are 0\.38 to 0\.56 of the height, try 0\.78/,
  )
})

test('the model judges the measures in place of the plain ranges', () => {
  const far: Problem = {
    message: 'body.waist 0.55 at 2.05 m is far from the people the model knows (3.6 deviations): try 0.72 or more',
    severity: 'warning',
    kind: 'measure',
    path: ['body', 'waist'],
    field: 'waist',
  }
  const asked: Person[] = []
  const judge = (person: Person) => (asked.push(person), [far])
  expect(checkPerson({ body: { height: 2.2, waist: 0.45 } }, { judge })).toEqual([far])
  expect(asked).toEqual([{ body: { height: 2.2, waist: 0.45 } }])
  // A child stays a child, whatever the model says; a text with errors is never judged.
  expect(checkPerson({ body: { height: 1.2 } }, { judge }).map(({ message }) => message)).toEqual([
    expect.stringMatching(/adults only/),
    far.message,
  ])
  expect(checkPerson({ body: { height: 168 } }, { judge })).toHaveLength(1)
  expect(asked).toHaveLength(2)
  const no: Problem = { message: 'no body has these measures', severity: 'error', path: ['body'] }
  expect(checkPerson({ hair: { style: 'bald', length: 1 } }, { judge: () => [no, far] })).toEqual([no])
})

test('what does nothing or looks wrong is a warning', () => {
  expect(messages({ hair: { style: 'bald', length: 0.5, color: '#000000' } })).toEqual([
    'hair.length does nothing on a bald head: leave it out, or take another style',
    'hair.color does nothing on a bald head: leave it out, or take another style',
  ])
  expect(first({ wear: [{ kind: 'jacket', open: true }] })).toMatchObject({ kind: 'wear', path: ['wear', 0, 'open'] })
  expect(checkPerson({ wear: [{ kind: 'shirt' }, { kind: 'jacket', open: true }] })).toEqual([])
  expect(first({ wear: [{ kind: 'shirt', color: '#d9a880' }] })).toMatchObject({ kind: 'color', severity: 'warning' })
  expect(checkPerson({ skin: { color: '#7a4f38' }, wear: [{ kind: 'shirt', color: '#d9a880' }] })).toEqual([])
})

test('a person is read, or all its errors are told at once', () => {
  const given = { name: 'Anna', wear: [{ kind: 'shirt' }] }
  const person = readPerson(given)
  expect(person).toEqual(given as Person)
  expect(person.wear).not.toBe(given.wear as Person['wear'])
  expect(() => readPerson({ body: { height: 168 }, hair: 'bob' })).toThrow(
    'This is no person yet:\n- body.height is 168 m: measures are in metres, write 1.68\n- hair has fields of its own: write hair: { style: bob }',
  )
  // Warnings don't stop anybody.
  expect(readPerson({ body: { height: 1.2 } })).toEqual({ body: { height: 1.2 } })
})

test('many problems are summed up by kind', () => {
  const few = checkPerson({ body: { height: 1.2 } })
  expect(warningLines(few)).toEqual([few[0]!.message])
  const many = checkPerson({
    body: { height: 2.3, chest: 0.6, waist: 0.45, hip: 0.6, neck: 0.22, thigh: 0.35, arm: 0.4 },
    hair: { style: 'bald', length: 1, volume: 1 },
    wear: [{ kind: 'jacket', open: true }],
  })
  expect(many.length).toBeGreaterThan(8)
  const lines = warningLines(many)
  expect(lines).toHaveLength(3)
  expect(lines[0]).toMatch(
    /^measure \(7\): body\.height, body\.chest, body\.waist, body\.hip, body\.neck, …; the first: body\.height 2\.3/,
  )
  expect(lines[1]).toMatch(/^wear \(1\): wear\[0\]: an open jacket/)
  expect(lines[2]).toMatch(/^hair \(2\): hair\.length, hair\.volume; the first: /)
  expect(warningLines(many, 3)).toEqual(lines)
  expect(warningLines(many, 20)).toHaveLength(many.length)
})

test('a path always leads to something that is there', () => {
  const texts: unknown[] = [
    { skin: { color: null } },
    { hair: {} },
    { wear: [{}] },
    { wear: [{ kind: 'jacket' }, { kind: 'shirt', sleves: 1 }] },
    { body: { leg: 1 }, face: { nose: 1 } },
  ]
  for (const text of texts) {
    for (const { path } of checkPerson(text)) {
      let at: unknown = text
      for (const key of path) {
        expect(Object.hasOwn(at as object, key)).toBe(true)
        at = (at as Record<string | number, unknown>)[key]
      }
    }
  }
})

test('a value without an end is said as shortly as any other', () => {
  // As aliases in YAML make it: few letters, and more values than there is room for.
  let wide: unknown = 1
  for (let i = 0; i < 60; i++) wide = [wide, wide]
  const loop: unknown[] = []
  loop.push(loop)
  const long = new Array(10_000_000).fill(0)
  for (const value of [wide, long]) expect(messages({ body: { height: value } })[0]).toMatch(/, got \[[[\],01]+$/)
  expect(messages({ body: { height: loop } })[0]).toMatch(/got something no file can hold$/)
  expect(messages({ body: { height: { a: [1, undefined, 'x'], b: NaN } } })[0]).toMatch(
    /got \{"a":\[1,null,"x"\],"b":NaN\}$/,
  )
})

test('oversized wear array stops at the limit without checking every entry', () => {
  const problems = checkPerson({ wear: new Array(100_000) })
  expect(problems).toHaveLength(1)
  expect(problems[0]!.message).toMatch(/up to 6 garments/)
})
