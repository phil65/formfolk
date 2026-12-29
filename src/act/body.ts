import { add, inverse, scaled, sub, times, turned } from '../figure/math.js'
import type { Pose, Quat, Vec3 } from '../figure/types.js'
import { SHAPES } from '../model/names.js'
import { gestureAt } from './gestures.js'
import { carryThings, fetchThings, stoop, visitsAt } from './holding.js'
import { carriedAt, heightAt, seatingOf } from './hips.js'
import { armAt, armTo, blendArm, setLeg } from './limbs.js'
import { clamp, lerp, mix, near, pitch, RAD, roll, slerp, slerpPast, smooth, yaw } from './math.js'
import { blink, drift, held } from './noise.js'
import { Frame, ON_THIGH, SIDES, thighOf } from './rig.js'
import { speak } from './say.js'
import { EYE_SHAPES } from './shapes.js'
import { feltAt, following, type Look, lookedAt, shown, type Told } from './told.js'

/** How far each part turns to what is looked at, in degrees: the chest only when it is far to the side. */
const chestFor = (around: number): number => Math.sign(around) * clamp((Math.abs(around) - 35) * 0.5, 0, 40)
const headFor = (around: number): number => clamp((around - chestFor(around)) * 0.8, -70, 70)
const EYES = { around: 28, up: 18, down: 24 }

/** Where the head is by the first pass alone: over where they stand, lower when they sit. */
export function headBy(told: Told, t: number): Vec3 {
  const { legs, rig } = told
  const at = legs.at(t)
  const sitting = legs.sitting(t)
  const eyes = rig.figure.measures.eyeHeight
  let [x, y, z] = [at.x, (at.floor ?? legs.ground(at.x, at.z)) + eyes, at.z]
  if (sitting.on) {
    const hips = rig.rest[0]![1]
    const { seat } = rig.figure.measures
    const over = seat === undefined ? 0.11 * rig.scale : seat + hips - rig.rest[rig.legs.left.hip]![1]
    const { back, up } = seatingOf(told, t, sitting.on, sitting.weight)
    x = lerp(x, sitting.on.x, back)
    z = lerp(z, sitting.on.z, back)
    y = lerp(y, sitting.on.height + eyes - hips + over, up)
  }
  return [x, y, z]
}

/** The second pass: the whole body at a second, from everything that was told. */
export function poseOf(told: Told, t: number): Pose {
  const { rig, legs, manner, seed } = told
  const { joint } = rig
  const frame = new Frame(rig)
  const carried = carriedAt(told, t)
  const { at, gait, going, sitting, feet, ahead, aside, spread, pelvis, list, lean, bow, hips } = carried
  const alive = told.idle ? 1 : 0
  const shapes = new Float32Array(SHAPES.length)
  const felt = feltAt(told, t, shapes)
  const breath =
    alive *
    Math.sin((2 * Math.PI * t) / manner.breath + 6 * drift(0, 1, seed, 'breath')) *
    (1 + 0.3 * drift(t, 7, seed, 'deep'))

  frame.move([carried.x, heightAt(told, t, carried), carried.z])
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
  // Who looks at nothing in particular looks at what they take or put down.
  const visits = visitsAt(told, t)
  const sees = visits.reduce<(typeof visits)[number] | undefined>(
    (a, b) => (a && a.share >= b.share ? a : b),
    undefined,
  )
  const seen = sees && { where: sees.thing, at: t, until: t }
  const drawn = sees ? smooth(sees.share / 0.6) : 0
  // Who looks at nothing in particular looks where they turn to, before the body gets there.
  const early = clamp(legs.at(t + 0.35).heading - at.heading, -40, 40)
  const [headAround, headUp] = following(told, t, 0.55, (look) => {
    const at = (to: Look): [number, number] => {
      const [yawTo, up] = around(to)
      return [headFor(yawTo), clamp(up * 0.7, -40, 30)]
    }
    if (look) return at(look)
    const idle = [
      0.8 * early + wander * 7 * held(t, 4.3, 0.7, seed, 'head'),
      wander * 3 * held(t, 5.3, 0.8, seed, 'chin'),
    ] as const
    if (!seen) return idle
    const [a, b] = at(seen)
    return [lerp(idle[0], a, drawn), lerp(idle[1], b, drawn)]
  })

  // Spine: against the hips, bowed by speed, manner and feeling, lifted by breath.
  const spine = {
    yaw: (-1.7 * pelvis + chestLook) / 3,
    roll: (-0.9 * list) / 3,
    pitch: (0.75 * lean + manner.back + felt.back - 0.9 * breath + 0.6 * bow + 4 * sitting.weight) / 3,
  }
  const third = times(yaw(spine.yaw), times(roll(spine.roll), pitch(spine.pitch)))
  for (const name of ['spine_1', 'spine_2', 'spine_3'] as const) frame.set(joint[name], third)
  const back = manner.shoulders
  const up = 0.7 * breath + felt.shoulders
  frame.set(joint.left_shoulder, times(yaw(back), roll(up)))
  frame.set(joint.right_shoulder, times(yaw(-back), roll(-up)))

  const bent = stoop(frame, told, visits, carried)
  const chest = frame.world(joint.spine_3)

  // Arms swing against the legs, and hang down from a back that is bent.
  const swing = 22 * manner.swing * lerp(1, gait.swing, going) * spread
  for (const side of SIDES) {
    const arm = rig.arms[side]
    const swung = clamp(side === 'left' ? -swing : swing, -55, 55)
    const forth = swung - going * gait.back + 0.9 * bent
    const elbow = going * gait.elbow + Math.max(0, swung) * 0.35
    // In front of the belly the forearms point inward; behind, a hand passes beside the hip.
    const out = side === 'left' ? 1 : -1
    const inward = -out * going * gait.inward * smooth((swung + 25) / 50)
    const lifted = out * going * (gait.inward / 3)
    if (forth !== 0) frame.turnIn(arm.arm, chest, times(roll(lifted), pitch(-forth)))
    if (elbow !== 0) frame.turnIn(arm.elbow, chest, times(yaw(inward), pitch(-elbow)))
    const fist = going * gait.fist
    if (fist > 0) for (const [j, turn] of rig.hands[side].fist) frame.set(j, slerp(frame.get(j), turn, fist))
  }

  // Legs last among the limbs that carry: the feet are where the steps put them.
  for (const side of SIDES) setLeg(frame, rig.legs[side], feet[side], at.heading + pelvis)

  // Sitting: hands on the thighs, from early on, so that a thigh comes up under a hand and not through it. Arms too
  // short for that go down beside the hips.
  if (sitting.weight > 0) {
    const laid = smooth(sitting.weight / 0.35)
    for (const side of SIDES) {
      const leg = rig.legs[side]
      const thick = thighOf(rig.figure)
      const hip = frame.place(leg.hip)
      const on = mix(hip, frame.place(leg.knee), ON_THIGH.along)
      const front = turned(frame.world(leg.hip), [0, 0, 1])
      const out = side === 'left' ? 1 : -1
      const pole: Vec3 = [aside[0] * out * 0.4 - ahead[0], -0.3, aside[2] * out * 0.4 - ahead[2]]
      const over = add(on, add(scaled(front, ON_THIGH.over * thick + 0.03), scaled(aside, ON_THIGH.out * out * thick)))
      const wide = 1.15 * Math.abs(rig.rest[rig.arms[side].arm]![0]) - Math.abs(rig.rest[leg.hip]![0])
      // The wrist stays over the seat by about a palm: the fingers point down.
      const by = add(
        add(hip, [0, 0.25 * rig.arms[side].fore, 0]),
        add(scaled(aside, out * wide), scaled(ahead, 0.3 * leg.thigh)),
      )
      const to = rig.beside > 0 ? mix(over, by, rig.beside) : over
      blendArm(frame, rig.arms[side], armTo(frame, rig.arms[side], to, pole), laid)
    }
  }

  carryThings(frame, told, t, carried)

  // Gestures over that, and what they add to the head.
  let nod: Vec3 = [0, 0, 0]
  for (const gesture of told.gestures) {
    if (t < gesture.at || t > gesture.until) continue
    const { made } = gesture
    const now = gestureAt(made, t - gesture.at, gesture.until - gesture.at)
    made.joints.forEach((j, i) => {
      const to = slerpPast(made.turns[now.key]![i]!, made.turns[now.next]![i]!, now.share)
      frame.set(j, slerp(frame.get(j), to, now.weight))
    })
    const more = mix(made.head[now.key]!, made.head[now.next]!, now.share)
    nod = [nod[0] + now.weight * more[0], nod[1] + now.weight * more[1], nod[2] + now.weight * more[2]]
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
      pitch(manner.head + felt.head + nod[0] - headUp + 0.5 * bent),
      roll(felt.tilt + nod[2] + wander * 1.5 * drift(t, 6.1, seed, 'tilt')),
    ),
  )
  frame.stand(joint.neck, slerp(chest, headTo, 0.5))
  frame.stand(joint.head, headTo)

  // The eyes take what is left, at once.
  const between = mix(frame.place(joint.left_eye), frame.place(joint.right_eye), 0.5)
  const fromHead: Quat = inverse(headTo)
  const [eyesAround, eyesUp] = following(told, t, 0.13, (look) => {
    const at = (one: Look): [number, number] => {
      const to = turned(fromHead, sub(lookedAt(one, t, between), between))
      return [
        clamp(Math.atan2(to[0], to[2]) / RAD, -EYES.around, EYES.around),
        clamp(Math.atan2(to[1], Math.hypot(to[0], to[2])) / RAD, -EYES.down, EYES.up),
      ]
    }
    if (look) return at(look)
    const idle = [
      0.4 * early + wander * 6 * held(t, 1.9, 0.07, seed, 'eyes'),
      wander * 3 * held(t, 2.7, 0.07, seed, 'lids'),
    ] as const
    if (!seen) return idle
    const [a, b] = at(seen)
    return [lerp(idle[0], a, drawn), lerp(idle[1], b, drawn)]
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

  if (told.holds.length) {
    // The poses above were set past the frame: from here on it stands as they have it.
    frame.move(root)
    frame.set(0, frame.get(0))
    fetchThings(frame, told, t, visits, carried)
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
