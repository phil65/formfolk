import { JOINTS } from '../model/names.js'
import { FINGERS, HAND_SHAPE_NAMES } from './hands.js'
import { EASES } from './math.js'

const EXAMPLE =
  '{ seconds: 2, keys: [{ at: 0.3, reach: { right: { at: [0.1, 0.25, 0.3], palm: [0, 0, 1] } } }, { at: 0.7, reach: { right: { at: [0.1, 0.25, 0.3], palm: [0, 0, 1] } } }] }'
const KEY = ['at', 'aims', 'turns', 'head', 'reach', 'hands', 'ease']
const PLACE = ['at', 'from', 'fingers', 'palm', 'elbow']
const SIDES = ['left', 'right']
const ARM = ['shoulder', 'arm', 'elbow', 'hand']

const fields = (v: unknown): Record<string, unknown> | undefined =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined
const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const three = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every(number)
const way = (v: unknown): boolean => three(v) && Math.hypot(...v) > 1e-6
const unknown = (where: string, given: Record<string, unknown>, names: readonly string[]): string[] => {
  const wrong = Object.keys(given).filter((name) => !names.includes(name))
  return wrong.length ? [`${where} has no ${wrong.join(', ')}. Its fields: ${names.join(', ')}`] : []
}
const joint = (where: string, name: string): string[] =>
  (JOINTS as readonly string[]).includes(name)
    ? []
    : [
        `${where}: there is no joint "${name}". Joints are named like head, neck, spine_3, left_arm, left_elbow, left_hand`,
      ]

function fingersWrong(where: string, given: unknown): string[] {
  if (typeof given === 'string') {
    return (HAND_SHAPE_NAMES as string[]).includes(given)
      ? []
      : [`${where}: there is no shape of a hand "${given}". There are: ${HAND_SHAPE_NAMES.join(', ')}`]
  }
  const hand = fields(given)
  const like = `a shape by its name or finger by finger, like { index: 0, thumb: 1, pinky: { bend: [1, 1, 0], spread: 0.5 } }`
  if (!hand) return [`${where} is ${like}`]
  const out = unknown(where, hand, FINGERS)
  for (const [finger, shape] of Object.entries(hand)) {
    const { bend, spread } = fields(shape) ?? {}
    const sound = number(shape) || (three(bend) && (spread === undefined || number(spread)))
    if (!sound)
      out.push(`${where}.${finger} is a number from 0 (straight) to 1 (closed), or { bend: [a, b, c], spread }`)
  }
  return out
}

function placeWrong(where: string, side: string, given: unknown): string[] {
  const place = fields(given)
  const like = `like { at: [0, 0.1, 0.3], from: "spine_3", fingers: [0, 1, 0], palm: [0, 0, 1] }`
  if (!place) return [`${where} is where the ${side} hand is, ${like}`]
  const out = unknown(where, place, PLACE)
  if (!three(place.at)) {
    out.push(
      `${where} needs at: metres to their left, up and forward from the joint \`from\` (the chest without), ${like}`,
    )
  }
  if (place.from !== undefined) {
    const from = String(place.from)
    out.push(...joint(`${where}.from`, from))
    if (ARM.some((part) => from.startsWith(`${side}_${part}`))) {
      out.push(
        `${where}.from is "${from}", a joint of the arm that reaches: count from one of the body or the other arm`,
      )
    }
  }
  for (const name of ['fingers', 'palm', 'elbow']) {
    if (place[name] !== undefined && !way(place[name])) {
      out.push(`${where}.${name} is a direction as three numbers, not all 0: [0, 1, 0] is up, [0, 0, 1] forward`)
    }
  }
  return out
}

function keyWrong(where: string, given: unknown, before: number): string[] {
  const key = fields(given)
  if (!key) return [`${where} is a moment of the gesture, like { at: 0.3, head: [10, 0, 0] }`]
  const out = unknown(where, key, KEY)
  const { at } = key
  if (typeof at !== 'number' || !(at >= 0 && at <= 1)) {
    out.push(`${where} needs at: the share of the gesture's time at which the body is so, from 0 to 1`)
  } else if (at <= before) {
    out.push(`${where}.at is ${at}, not after the key before it (${before}): keys come in the order of their time`)
  }
  for (const name of ['aims', 'turns']) {
    if (key[name] === undefined) continue
    const joints = fields(key[name])
    const what = name === 'aims' ? 'the direction its bone points' : 'degrees about x, y and z'
    if (!joints) {
      out.push(`${where}.${name} gives joints ${what}, like { right_arm: [-0.8, 0.1, 0.3] }`)
      continue
    }
    for (const [named, to] of Object.entries(joints)) {
      out.push(...joint(`${where}.${name}`, named))
      if (name === 'aims' ? !way(to) : !three(to)) out.push(`${where}.${name}.${named} is ${what}, as three numbers`)
    }
  }
  if (key.head !== undefined && !three(key.head)) {
    out.push(`${where}.head is three numbers of degrees: down, to their left, tilted to their left`)
  }
  for (const name of ['reach', 'hands']) {
    if (key[name] === undefined) continue
    const sides = fields(key[name])
    if (!sides || Object.keys(sides).some((side) => !SIDES.includes(side))) {
      out.push(`${where}.${name} has a hand by its side, like { right: … }; the sides are left and right`)
      continue
    }
    for (const [side, value] of Object.entries(sides)) {
      const at = `${where}.${name}.${side}`
      out.push(...(name === 'reach' ? placeWrong(at, side, value) : fingersWrong(at, value)))
      const aimed = Object.keys(fields(key.aims) ?? {}).filter((named) => named.startsWith(`${side}_`))
      if (name === 'reach' && aimed.some((named) => ARM.some((part) => named === `${side}_${part}`))) {
        out.push(`${where} has reach and aims for the ${side} arm: leave one of them out`)
      }
    }
  }
  if (key.ease !== undefined && !(EASES as readonly unknown[]).includes(key.ease)) {
    out.push(`${where}: there is no ease "${String(key.ease)}". There are: ${EASES.join(', ')}`)
  }
  return out
}

/**
 * What is wrong with a gesture that came as data, each with what to write instead; nothing when it can be made. A
 * place a hand can not reach is no error: the arm goes as far as it does.
 */
export function checkGesture(given: unknown): string[] {
  const gesture = fields(given)
  if (!gesture) return [`A gesture is seconds and keys, like ${EXAMPLE}`]
  const out = unknown('A gesture', gesture, ['seconds', 'keys', 'repeat'])
  const { seconds, keys, repeat } = gesture
  if (typeof seconds !== 'number' || !(seconds > 0) || !Number.isFinite(seconds)) {
    out.push('A gesture needs seconds: how long it takes as it is, a number above 0')
  }
  if (repeat !== undefined && typeof repeat !== 'boolean') {
    out.push('repeat is true (a longer time repeats what is between the first and the last key) or false')
  }
  if (!Array.isArray(keys) || !keys.length) return [...out, `A gesture needs keys: at least one, like ${EXAMPLE}`]
  let before = -1
  keys.forEach((key, at) => {
    out.push(...keyWrong(`keys[${at}]`, key, before))
    const time = fields(key)?.at
    if (typeof time === 'number') before = time
  })
  return out
}
