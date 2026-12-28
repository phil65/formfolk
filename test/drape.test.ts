import { expect, test } from 'bun:test'
import { buildFigure, posed, POSES } from '../src/figure'
import { model } from './body'

const carla = buildFigure({ wear: [{ kind: 'skirt', length: 0.9 }] }, model)
const skirt = carla.parts.find(({ name }) => name === 'skirt')!

function jump(a: Float32Array, b: Float32Array): number {
  let worst = 0
  for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i]! - b[i]!))
  return worst
}

test('tilting the hips moves a skirt without a jump', () => {
  let worst = 0
  let where = 0
  let before: Float32Array | undefined
  for (let tilt = 55; tilt <= 89; tilt += 0.05) {
    const pose = POSES.stride(carla)
    const half = (tilt * Math.PI) / 360
    pose.turns.set([Math.sin(half), 0, 0, Math.cos(half)], 0)
    const now = posed(carla, skirt, pose)
    if (before && jump(before, now) > worst) [worst, where] = [jump(before, now), tilt]
    before = now
  }
  expect(worst, `at ${where.toFixed(2)} degrees`).toBeLessThan(0.004)
})
