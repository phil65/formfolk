import { inverse, sub, times, turned } from '../figure/math.js'
import type { Pose, Quat, Vec3 } from '../figure/types.js'
import { SHAPES } from '../model/names.js'
import { shapeIndex } from './feelings.js'
import { GAITS } from './gaits.js'
import { gestureAt } from './gestures.js'
import { armAt, armTo, blendArm, setLeg } from './limbs.js'
import { clamp, forward, leftward, lerp, mix, near, pitch, RAD, roll, slerp, yaw } from './math.js'
import { blink, drift, held } from './noise.js'
import { Frame, SIDES } from './rig.js'
import { speak } from './say.js'
import { feltAt, following, type Look, lookedAt, shown, type Told } from './told.js'

/** How far each part turns to what is looked at, in degrees: the chest only when it is far to the side. */
const chestFor = (around: number): number => Math.sign(around) * clamp((Math.abs(around) - 35) * 0.5, 0, 40)
const headFor = (around: number): number => clamp((around - chestFor(around)) * 0.8, -70, 70)
const EYES = { around: 28, up: 18, down: 24 }

/** The lowest of some heights, without a kink where one takes over from another. */
function lowest(heights: number[]): number {
  const sharp = 220
  const least = Math.min(...heights)
  let sum = 0
  for (const height of heights) sum += Math.exp(-sharp * (height - least))
  return least - Math.log(sum) / sharp
}

const EYE_SHAPES = {
  left: [shapeIndex('eyes_look_left_l'), shapeIndex('eyes_look_left_r')],
  right: [shapeIndex('eyes_look_right_l'), shapeIndex('eyes_look_right_r')],
  up: [shapeIndex('eyes_look_up_l'), shapeIndex('eyes_look_up_r')],
  down: [shapeIndex('eyes_look_down_l'), shapeIndex('eyes_look_down_r')],
  closed: [shapeIndex('eyes_closed_l'), shapeIndex('eyes_closed_r')],
}

/** Where the head is by the first pass alone: over where they stand, lower when they sit. */
export function headBy(told: Told, t: number): Vec3 {
  const { legs, rig } = told
  const at = legs.at(t)
  const sitting = legs.sitting(t)
  const eyes = rig.figure.measures.eyeHeight
  let [x, y, z] = [at.x, legs.ground(at.x, at.z) + eyes, at.z]
  if (sitting.on) {
    const hips = rig.rest[0]![1]
    x = lerp(x, sitting.on.x, sitting.weight)
    z = lerp(z, sitting.on.z, sitting.weight)
    y = lerp(y, sitting.on.height + eyes - hips + 0.11 * rig.scale, sitting.weight)
  }
  return [x, y, z]
}

/** The second pass: the whole body at a second, from everything that was told. */
export function poseOf(told: Told, t: number): Pose {
  const { rig, legs, manner, seed } = told
  const { joint } = rig
  const frame = new Frame(rig)
  const at = legs.at(t)
  const way = at.move?.kind === 'way' ? at.move : undefined
  const gait = way?.gait ?? GAITS.walk
  const going = way && way.pace > 0 ? clamp(at.speed / way.pace) : 0
  const sitting = legs.sitting(t)
  const still = (1 - going) * (1 - sitting.weight)
  const alive = told.idle ? 1 : 0
  const shapes = new Float32Array(SHAPES.length)
  const felt = feltAt(told, t, shapes)

  // Feet first: the body hangs between them.
  const feet = { left: legs.foot('left', t), right: legs.foot('right', t) }
  const ahead = forward(at.heading)
  const aside = leftward(at.heading)
  const seen = (foot: (typeof feet)['left']) => {
    const [dx, dz] = [foot.ankle[0] - at.x, foot.ankle[2] - at.z]
    return { ahead: dx * ahead[0] + dz * ahead[2], aside: dx * aside[0] + dz * aside[2] }
  }
  const left = seen(feet.left)
  const right = seen(feet.right)
  const spread = clamp((left.ahead - right.ahead) / rig.legLength, -1.2, 1.2)
  const load = feet.left.load + feet.right.load || 1
  const over = (left.aside * feet.left.load + right.aside * feet.right.load) / load

  // Standing alive: weight from one leg to the other, breath.
  const shift = alive * still * held(t, manner.shift, 1.8, seed, 'shift')
  const breath =
    alive *
    Math.sin((2 * Math.PI * t) / manner.breath + 6 * drift(0, 1, seed, 'breath')) *
    (1 + 0.3 * drift(t, 7, seed, 'deep'))

  // Hips: over the foot that carries, turned with the leg in front, hanging to the side of the leg in the air.
  const pelvis = -7 * spread
  const list = -3.5 * (feet.left.air - feet.right.air) * (0.4 + 0.6 * going) + 2.4 * shift
  const lean = going * gait.lean
  const bow = sitting.bow * 42
  const hips = times(yaw(at.heading + pelvis), times(roll(list), pitch(0.25 * lean + 0.4 * bow)))
  const sideways = 0.45 * over + 0.03 * rig.scale * shift
  const along = rig.rest[0]![2] + alive * still * 0.004 * drift(t, 3.1, seed, 'sway')
  let x = at.x + ahead[0] * along + aside[0] * sideways
  let z = at.z + ahead[2] * along + aside[2] * sideways
  // A run goes down on each landing and up in each flight.
  let bob = 0
  if (way && (gait.dip || gait.hop)) {
    const landed = gait.phases[2]
    // The same foot lands again two steps on, so its toes leave two steps after the phase says.
    const grounded = Math.min(1, 2 + gait.phases[1] - landed)
    const phase = (((at.done / way.step - landed) % 1) + 1) % 1
    bob =
      going *
      rig.scale *
      (phase < grounded
        ? -gait.dip * Math.sin((Math.PI * phase) / grounded)
        : gait.hop * Math.sin((Math.PI * (phase - grounded)) / (1 - grounded)))
  }
  // A walk is highest over the standing foot and lowest between two steps.
  if (way) {
    const fall = (0.085 * way.step * way.step) / rig.legLength
    bob -= going * fall * (1 - Math.cos(2 * Math.PI * (at.done / way.step - 0.1))) * 0.5
  }
  let height = legs.ground(at.x, at.z) + rig.rest[0]![1] - (manner.sag + going * gait.crouch) * rig.scale + bob
  if (sitting.on) {
    const seat = sitting.on
    x = lerp(x, seat.x, sitting.weight)
    z = lerp(z, seat.z, sitting.weight)
    const seated = seat.height + rig.rest[0]![1] - rig.rest[rig.legs.left.hip]![1] + 0.085 * rig.scale
    height = lerp(height, seated, sitting.weight)
  }
  // Lowered until both legs reach.
  const heights = [height]
  for (const side of SIDES) {
    const leg = rig.legs[side]
    const out = turned(hips, sub(rig.rest[leg.hip]!, rig.rest[0]!))
    const reach = 0.996 * (leg.thigh + leg.shin)
    const far = Math.hypot(feet[side].ankle[0] - x - out[0], feet[side].ankle[2] - z - out[2])
    const up = Math.sqrt(Math.max(reach * reach - far * far, (0.45 * reach) ** 2))
    heights.push(feet[side].ankle[1] + up - out[1])
  }
  frame.move([x, lowest(heights), z])
  frame.set(0, hips)

  // What they look at decides the chest before the arms hang on it.
  const head = headBy(told, t)
  const around = (look: Look): [number, number] => {
    const to = sub(lookedAt(look, t, head), head)
    const flat = Math.hypot(to[0], to[2])
    return [near(0, Math.atan2(to[0], to[2]) / RAD - at.heading), Math.atan2(to[1], flat) / RAD]
  }
  const [chestLook] = following(told, t, 0.9, (look) => (look ? [chestFor(around(look)[0]), 0] : [0, 0]))
  const wander = alive * manner.restless
  const [headAround, headUp] = following(told, t, 0.55, (look) => {
    if (!look) return [wander * 7 * held(t, 4.3, 0.7, seed, 'head'), wander * 3 * held(t, 5.3, 0.8, seed, 'chin')]
    const [yawTo, up] = around(look)
    return [headFor(yawTo), clamp(up * 0.7, -40, 30)]
  })

  // Spine: against the hips, bowed by speed, manner and feeling, lifted by breath.
  const spine = {
    yaw: (-1.7 * pelvis + chestLook) / 3,
    roll: (-0.9 * list) / 3,
    pitch: (0.75 * lean + manner.back + felt.back - 0.9 * breath + 0.6 * bow + 4 * sitting.weight) / 3,
  }
  const third = times(yaw(spine.yaw), times(roll(spine.roll), pitch(spine.pitch)))
  for (const name of ['spine_1', 'spine_2', 'spine_3'] as const) frame.set(joint[name], third)
  const chest = frame.world(joint.spine_3)
  const back = manner.shoulders
  const up = 0.7 * breath + felt.shoulders
  frame.set(joint.left_shoulder, times(yaw(back), roll(up)))
  frame.set(joint.right_shoulder, times(yaw(-back), roll(-up)))

  // Arms swing against the legs.
  const swing = 22 * manner.swing * lerp(1, gait.swing, going) * spread
  for (const side of SIDES) {
    const arm = rig.arms[side]
    const forth = clamp(side === 'left' ? -swing : swing, -55, 55)
    const elbow = going * gait.elbow + Math.max(0, forth) * 0.35
    if (forth !== 0) frame.turnIn(arm.arm, chest, pitch(-forth))
    if (elbow !== 0) frame.turnIn(arm.elbow, chest, pitch(-elbow))
    const fist = going * gait.fist
    if (fist > 0) for (const [j, turn] of rig.hands[side].fist) frame.set(j, slerp(frame.get(j), turn, fist))
  }

  // Legs last among the limbs that carry: the feet are where the steps put them.
  for (const side of SIDES) setLeg(frame, rig.legs[side], feet[side], at.heading + pelvis)

  // Sitting: hands on the thighs.
  if (sitting.weight > 0) {
    for (const side of SIDES) {
      const leg = rig.legs[side]
      const thick = rig.figure.measures.thigh / (2 * Math.PI)
      const on = mix(frame.place(leg.hip), frame.place(leg.knee), 0.62)
      const out = side === 'left' ? 1 : -1
      const pole: Vec3 = [aside[0] * out - ahead[0] * 0.6, -0.3, aside[2] * out - ahead[2] * 0.6]
      const goal = armTo(frame, rig.arms[side], [on[0], on[1] + 0.75 * thick + 0.03, on[2]], pole)
      blendArm(frame, rig.arms[side], goal, sitting.weight)
    }
  }

  // Gestures over that, and what they add to the head.
  let nod: Vec3 = [0, 0, 0]
  for (const gesture of told.gestures) {
    if (t < gesture.at || t > gesture.until) continue
    const { made } = gesture
    const now = gestureAt(made, t - gesture.at, gesture.until - gesture.at)
    made.joints.forEach((j, i) => {
      const to = slerp(made.turns[now.key]![i]!, made.turns[now.next]![i]!, now.share)
      frame.set(j, slerp(frame.get(j), to, now.weight))
    })
    const add = mix(made.head[now.key]!, made.head[now.next]!, now.share)
    nod = [nod[0] + now.weight * add[0], nod[1] + now.weight * add[1], nod[2] + now.weight * add[2]]
  }
  for (const reach of told.reaches) {
    const weight = shown(t, reach, 0.5, 0.5)
    if (weight === 0) continue
    const side = reach.side()
    const out = side === 'left' ? 1 : -1
    const pole: Vec3 = [aside[0] * out * 0.6 - ahead[0] * 0.5, -0.6, aside[2] * out * 0.6 - ahead[2] * 0.5]
    const to = typeof reach.where === 'function' ? reach.where(t) : reach.where
    blendArm(frame, rig.arms[side], armTo(frame, rig.arms[side], to, pole), weight)
  }
  for (const point of told.points) {
    const weight = shown(t, point, 0.45, 0.5)
    if (weight === 0) continue
    const to = typeof point.where === 'function' ? point.where(t) : point.where
    const side = point.side()
    blendArm(frame, rig.arms[side], armAt(frame, rig.arms[side], to), weight)
    for (const [j, turn] of rig.hands[side].point) frame.set(j, slerp(frame.get(j), turn, weight))
  }

  // The head: where the look wants it in the world, whatever the back does; the neck goes half of the way.
  const headTo = times(
    yaw(at.heading + chestLook + headAround + nod[1]),
    times(
      pitch(manner.head + felt.head + nod[0] - headUp),
      roll(felt.tilt + nod[2] + wander * 1.5 * drift(t, 6.1, seed, 'tilt')),
    ),
  )
  frame.stand(joint.neck, slerp(chest, headTo, 0.5))
  frame.stand(joint.head, headTo)

  // The eyes take what is left, at once.
  const between = mix(frame.place(joint.left_eye), frame.place(joint.right_eye), 0.5)
  const fromHead: Quat = inverse(headTo)
  const [eyesAround, eyesUp] = following(told, t, 0.13, (look) => {
    if (!look) return [wander * 6 * held(t, 1.9, 0.07, seed, 'eyes'), wander * 3 * held(t, 2.7, 0.07, seed, 'lids')]
    const to = turned(fromHead, sub(lookedAt(look, t, between), between))
    return [
      clamp(Math.atan2(to[0], to[2]) / RAD, -EYES.around, EYES.around),
      clamp(Math.atan2(to[1], Math.hypot(to[0], to[2])) / RAD, -EYES.down, EYES.up),
    ]
  })
  const eyes = times(yaw(eyesAround), pitch(-eyesUp))
  frame.set(joint.left_eye, eyes)
  frame.set(joint.right_eye, eyes)

  // A pose by its name, over everything.
  let root = frame.root
  for (const posed of told.poses) {
    const weight = shown(t, posed, posed.blend, posed.blend)
    if (weight === 0) continue
    const { pose } = posed
    const facing = yaw(at.heading)
    const [px, py, pz] = turned(facing, pose.root)
    root = mix(root, [at.x + px, legs.ground(at.x, at.z) + py, at.z + pz], weight)
    for (let j = 0; j < rig.rest.length; j++) {
      const to: Quat = [pose.turns[j * 4]!, pose.turns[j * 4 + 1]!, pose.turns[j * 4 + 2]!, pose.turns[j * 4 + 3]!]
      frame.turns.set(slerp(frame.get(j), j === 0 ? times(facing, to) : to, weight), j * 4)
    }
  }

  // The face: feelings are in already; lids follow the eyes, the mouth speaks, the eyes blink.
  const lids = (names: number[], amount: number) => {
    for (const shape of names) shapes[shape]! += clamp(amount)
  }
  lids(EYE_SHAPES.left, eyesAround / EYES.around)
  lids(EYE_SHAPES.right, -eyesAround / EYES.around)
  lids(EYE_SHAPES.up, eyesUp / EYES.up)
  lids(EYE_SHAPES.down, -eyesUp / EYES.down)
  for (const speech of told.speeches) speak(speech, t, shapes)
  const shut = alive * blink(t, manner.blink, seed, 'blink')
  for (const shape of EYE_SHAPES.closed) shapes[shape] = Math.max(shapes[shape]!, shut)
  for (const face of told.faces) {
    const weight = shown(t, face, face.rise, face.fall)
    if (weight > 0) shapes[face.shape] = lerp(shapes[face.shape]!, face.amount, weight)
  }
  for (let i = 0; i < shapes.length; i++) shapes[i] = clamp(shapes[i]!)
  return { root, turns: frame.turns, shapes }
}
