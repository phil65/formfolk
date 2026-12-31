import type { BodyFacts, DrapeLine, SkinJoint, Vec3 } from '../figure/types.js'
import type { JointName } from '../model/names.js'
import { type Body, boneOf, jointAt } from './body.js'

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => x * x * (3 - 2 * x)

/** The six directions around the hips, as x and z: front left, left, back left, back right, right, front right. */
const AROUND = [
  [1, 1],
  [1, 0],
  [1, -1],
  [-1, -1],
  [-1, 0],
  [-1, 1],
] as const
/** Those of `AROUND` that look back. */
const BACK = [2, 3]
/** A heel counts as behind the knees when it is this many metres further back. */
const BEHIND = 0.12

/**
 * The joints of free cloth around the legs: one for each direction of `AROUND`, above the knees and below. Each turns
 * as the leg that is furthest out its way (`Drape`), so a skirt lies over the leg in front at its front and over the
 * leg behind at its back, and hangs between them.
 */
interface Drapes {
  /** The skinning joints above the knees, as `AROUND`, and those below. */
  upper: number[]
  lower: number[]
  /** As `upper` and `lower`, for a tail: at the sides and behind it hangs when the legs go forward. */
  tail: number[]
  tailLower: number[]
  /** Between the hip joints, and between the knees; x is half of the way from one leg to the other. */
  hip: Vec3
  knee: Vec3
  /** The joint of the hips itself, for cloth above the legs. */
  hips: number
}

const made = new WeakMap<BodyFacts['skeleton'], Drapes>()

/** The joints of free cloth of a body. The first call adds them to the end of its skeleton's skinning joints. */
function drapesOf(body: Body): Drapes {
  const { skeleton } = body.facts
  const known = made.get(skeleton)
  if (known) return known
  const index = (name: JointName) => skeleton.joints.findIndex((joint) => joint.name === name)
  const middle = (a: JointName, b: JointName): Vec3 => {
    const [p, q] = [jointAt(body.facts, a), jointAt(body.facts, b)]
    return [Math.abs(p[0] - q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]
  }
  const hip = middle('left_leg', 'right_leg')
  const knee = middle('left_knee', 'right_knee')
  const sides = ['left', 'right'] as const
  const line = (from: JointName, to: JointName, by: JointName, less = 0): DrapeLine => ({
    from: index(from),
    to: index(to),
    by: index(by),
    less,
  })
  // Cloth lies over the thighs, and below the knees it hangs from them over whichever shin is further out.
  const thighs = sides.map((side) => line(`${side}_leg`, `${side}_knee`, `${side}_knee`))
  const shins = sides.map((side) => line(`${side}_knee`, `${side}_foot`, `${side}_foot`))
  // Behind, a leg is hollow when its knee is bent: there the cloth spans from the hip straight to a heel that is
  // clearly further back than the knees, above the knee and below it.
  const spans = sides.map((side) => line(`${side}_leg`, `${side}_foot`, `${side}_foot`, BEHIND))
  const behind = sides.map((side) => line(`${side}_knee`, `${side}_foot`, `${side}_knee`))
  const follows = index('hips')
  const first = skeleton.skinning.length
  const more: SkinJoint[] = []
  for (const at of [hip, knee]) {
    AROUND.forEach(([x, z], k) => {
      const back = BACK.includes(k)
      const lines = at === hip ? [...thighs, ...(back ? spans : [])] : back ? [...behind, ...spans] : shins
      // A joint turns where its leg does. Exact numbers, no sines: the same bytes on every engine.
      const far = Math.sqrt(x * x + z * z)
      more.push({
        follows,
        driver: -1,
        fraction: 0,
        drape: {
          rest: [x * at[0], at[1], at[2]],
          toward: [x / far, 0, z / far],
          lines,
          on: at === hip ? -1 : first + k,
          // In a sit or deep squat, flared/pleated cloth behind the hips lies closer to the thighs instead of swinging into the floor.
          ...(at === hip && back && { lies: [1, 0.72, 0] }),
          // Below the knee, front cloth never tucks backward under a squatting shin and back cloth never tilts forward into the floor.
          ...(at === knee && back && { never: [0, 0, 1] }),
          ...(at === knee && z > 0 && { never: [0, 0, -1] }),
        },
      })
    })
  }
  const upper = AROUND.map((_, k) => first + k)
  const lower = AROUND.map((_, k) => first + AROUND.length + k)
  // A coat tail at the sides and behind hangs straight down from the hips and shortens with hip-to-ankle distance
  // in a sit or squat so long hems stay above the floor instead of stabbing through it.
  const tailSpans = sides.map((side) => line(`${side}_leg`, `${side}_foot`, `${side}_foot`, 0))
  const tail = [...upper]
  for (const k of [1, 2, 3, 4]) {
    tail[k] = first + more.length
    more.push({
      ...more[k]!,
      drape: { ...more[k]!.drape!, lines: tailSpans, never: [0, 0, 1] },
    })
  }
  const tailLower = [...lower]
  for (const k of [1, 2, 3, 4]) {
    tailLower[k] = first + more.length
    more.push({
      ...more[AROUND.length + k]!,
      drape: { ...more[AROUND.length + k]!.drape!, lines: tailSpans, on: tail[k]!, never: [0, 0, 1] },
    })
  }
  skeleton.skinning.push(...more)
  const drapes: Drapes = { upper, lower, tail, tailLower, hip, knee, hips: boneOf(body.facts, 'hips') }
  made.set(skeleton, drapes)
  return drapes
}

/**
 * The joints that free cloth at a point follows, their shares summing to 1. In front of the hips and behind them it
 * is the joint of its own side there, between the legs with the other side's; in a narrow band at the side the one of
 * the side; above the knees the upper ones, below them the lower ones, above the legs the hips. `tail`: it is not
 * held around the legs.
 */
export function drapedAt(body: Body, x: number, height: number, z: number, tail = false): Map<number, number> {
  const { hip, knee, hips, ...drapes } = drapesOf(body)
  const upper = tail ? drapes.tail : drapes.upper
  const lower = tail ? drapes.tailLower : drapes.lower
  const left = x >= 0
  const front = z >= hip[2]
  const side = 1 - smooth(clamp(Math.abs(z - hip[2]) / (0.5 * hip[0])))
  const own = smooth(clamp(0.5 + Math.abs(x) / (1.2 * hip[0])))
  const around: [number, number][] = [
    [left ? 1 : 4, side],
    [front ? (left ? 0 : 5) : left ? 2 : 3, (1 - side) * own],
    [front ? (left ? 5 : 0) : left ? 3 : 2, (1 - side) * (1 - own)],
  ]
  const legs = smooth(clamp((hip[1] + 0.02 - height) / 0.08))
  const shin = smooth(clamp((knee[1] - height) / (0.25 * (hip[1] - knee[1])) + 0.5))
  const shares = new Map<number, number>([[hips, 1 - legs]])
  for (const [direction, share] of around) {
    shares.set(upper[direction]!, legs * (1 - shin) * share)
    shares.set(lower[direction]!, legs * shin * share)
  }
  return shares
}
