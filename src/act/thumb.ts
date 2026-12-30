import { add, dot, scaled } from '../figure/math.js'
import type { Vec3 } from '../figure/types.js'
import { clamp, RAD } from './math.js'

/** Something round before a palm, and the thumb of that hand. */
export interface Round {
  /** Along the thing's middle line, to the side of the thumb. */
  line: Vec3
  /** Square to it: the way the fingers point, and where the palm faces. */
  ahead: Vec3
  palm: Vec3
  /** Half of how thick the thing is, and how many degrees the fingers point down it. */
  half: number
  slant: number
  /** How long the thumb's bones are, and how far its flesh is from them. */
  thumb: { long: readonly number[]; half: number }
}

/** The ball of a thumb is so much thicker than the thumb. */
const BALL = 2
/**
 * Degrees a thumb swings before the palm: so far without effort, so far with its ball clear of the thing, and so far with
 * the ball pressed against it.
 */
const SWING = { easy: 65, most: 85, pressed: 100 }
/** Degrees the two outer joints close at most, round something and opened. */
const CLOSES = [0, 60, 75] as const
const OPENED = [0, 12, 12] as const
/** Degrees an opened thumb is swung away from the thing. */
const AWAY = 20
/** Degrees the bones rise along the thing: where thumb and index finger meet, the thumb lies beside it. */
const RISE = [18, 8, 0] as const
/** So much less for each degree of slant: else a hand that comes from above has its thumb over the rim of a cup. */
const LOWER = 0.8
/** Degrees a bone rises at most to get clear of something that it can not get round. */
const STEEP = 45

/** From the thing's middle line to the ball of a thumb that lies against it. */
const ballOff = ({ half, thumb }: Round): number => half + BALL * thumb.half

/**
 * How much farther ahead the thing has to be so that the thumb gets round it without effort. `root` is where the thumb
 * begins, from the thing's middle.
 */
export function missingOf(round: Round, root: Vec3): number {
  const easy = SWING.easy * RAD
  return (ballOff(round) - dot(root, round.palm) * Math.cos(easy)) / Math.sin(easy) + dot(root, round.ahead)
}

/** Degrees at which a way from a point goes past a circle around zero without entering it; 0 is ahead, 90 the palm's way. */
function past(x: number, y: number, circle: number): number {
  const away = Math.hypot(x, y)
  return (Math.atan2(-y, -x) + (away > circle ? Math.asin(circle / away) : Math.PI / 2)) / RAD
}

/**
 * Degrees the first bone swings: until its ball is clear of the thing. Where it can not go so far, the ball gives way, and
 * the bone goes on only until the joint at its end is clear.
 */
function swingOf(round: Round, x: number, y: number, long: number): number {
  const clear = past(x, y, ballOff(round))
  if (clear <= SWING.most) return clear
  const [away, far] = [Math.hypot(x, y), round.half + round.thumb.half]
  const share = (far * far - away * away - long * long) / (2 * long * away || 1)
  const from = (Math.atan2(y, x) / RAD + 360) % 360
  return clamp(from - Math.acos(clamp(share, -1, 1)) / RAD, SWING.most, SWING.pressed)
}

/**
 * A thumb round the near side of something, opposite the fingers: where its three bones point. Each goes past the thing as
 * a tangent from where it begins, so the chain is straight until it touches and then lies round it. `open`: as the hand
 * comes to the thing, off it on the same side. A bone that would still enter the thing rises along it instead.
 */
export function thumbRound(round: Round, root: Vec3, open = false): Vec3[] {
  const { line, ahead, palm, slant, thumb } = round
  const far = round.half + thumb.half
  let [x, y] = [dot(root, ahead), dot(root, palm)]
  let last = 0
  return thumb.long.map((long, n) => {
    let rise = RISE[n]! - LOWER * slant
    let flat = long * Math.cos(rise * RAD)
    let angle: number
    if (n === 0) {
      angle = swingOf(round, x, y, flat)
      if (open) angle = Math.min(angle + AWAY, SWING.pressed)
    } else {
      angle = clamp(past(x, y, far), last - (open ? OPENED : CLOSES)[n]!, last)
    }
    last = angle
    const [c, s] = [Math.cos(angle * RAD), Math.sin(angle * RAD)]
    if (Math.hypot(x + flat * c, y + flat * s) < far - 1e-6) {
      const half = -(x * c + y * s)
      const enters = half - Math.sqrt(Math.max(0, half * half - x * x - y * y + far * far))
      rise = Math.max(rise, Math.min(Math.acos(clamp(enters / long)) / RAD, STEEP))
      flat = long * Math.cos(rise * RAD)
    }
    x += flat * c
    y += flat * s
    const level = add(scaled(ahead, c), scaled(palm, s))
    return add(scaled(level, Math.cos(rise * RAD)), scaled(line, Math.sin(rise * RAD)))
  })
}
