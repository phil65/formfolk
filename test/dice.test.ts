import { expect, test } from 'bun:test'
import { chance, mm, normal, pick, whole, within } from '../src/person/dice'

test('the same words give the same number, in every engine', () => {
  // These were the same in Bun 1.5 and Node 24.
  expect(chance(7, 'body', 0)).toBe(0.21752984006889164)
  expect(chance('a')).toBe(0.9311978991609067)
  expect(chance()).toBe(0.1684752767905593)
  expect(normal(7, 'body', 3)).toBe(-0.23553011706098914)
  expect(normal(0, 'face', 0)).toBe(0.27463040011934936)
  expect(within([2, 4], 'w')).toBe(2.001522606238723)
  expect(whole(1, 6, 'x')).toBe(6)
  expect(pick(['a', 'b', 'c'], 1, 'p')).toBe('c')
})

test('one more throw changes no other', () => {
  expect(chance(7, 'body', 1)).not.toBe(chance(7, 'body', 0))
  expect(chance(7, 'body', 0)).toBe(chance(7, 'body', 0))
  expect(chance(7, 'body')).not.toBe(chance(8, 'body'))
})

test('normal numbers are around 0, with 1 as their usual distance', () => {
  const many = Array.from({ length: 20_000 }, (_, i) => normal(i, 'test'))
  const mean = many.reduce((a, b) => a + b, 0) / many.length
  const spread = Math.sqrt(many.reduce((a, b) => a + b * b, 0) / many.length)
  expect(Math.abs(mean)).toBeLessThan(0.03)
  expect(Math.abs(spread - 1)).toBeLessThan(0.03)
  expect(Math.max(...many.map(Math.abs))).toBeLessThan(6)
})

test('whole numbers and picks stay within what was asked', () => {
  const dice = Array.from({ length: 600 }, (_, i) => whole(1, 6, i))
  expect(new Set(dice)).toEqual(new Set([1, 2, 3, 4, 5, 6]))
  expect(Array.from({ length: 50 }, (_, i) => within([2, 4], i)).every((n) => n >= 2 && n < 4)).toBe(true)
  expect(mm(-0.0001)).toBe(0)
  expect(mm(1.23456)).toBe(1.235)
})
