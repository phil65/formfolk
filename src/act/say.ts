import type { ShapeName } from '../model/names.js'
import { shapeIndex } from './feelings.js'

/** One opening of the mouth: a syllable. */
interface Sound {
  from: number
  to: number
  /** Shapes by their number and how far they go. */
  mouth: [shape: number, amount: number][]
  /** The lips are shut before it: m, b, p. */
  shut: boolean
}

export interface Speech {
  from: number
  to: number
  sounds: Sound[]
}

const pair = (name: string, amount: number): [number, number][] => [
  [shapeIndex(`${name}_l` as ShapeName), amount],
  [shapeIndex(`${name}_r` as ShapeName), amount],
]
const funnel = (amount: number): [number, number][] =>
  (['lb', 'lt', 'rb', 'rt'] as const).map((corner) => [shapeIndex(`lip_funneler_${corner}`), amount])
const jaw = (amount: number): [number, number][] => [[shapeIndex('jaw_drop'), amount]]

/** What the mouth does for a vowel. */
const VOWELS: Record<string, [number, number][]> = {
  a: [...jaw(0.6), ...pair('lower_lip_depressor', 0.3)],
  e: [...jaw(0.32), ...pair('lip_stretcher', 0.45)],
  i: [...jaw(0.18), ...pair('lip_stretcher', 0.7)],
  o: [...jaw(0.42), ...funnel(0.6)],
  u: [...jaw(0.22), ...pair('lip_pucker', 0.8), ...funnel(0.3)],
}
const PRESS = shapeIndex('lips_toward')
/** Every shape speech moves, by its number. */
export const SPEECH_SHAPES: readonly number[] = [
  PRESS,
  ...Object.values(VOWELS).flatMap((mouth) => mouth.map(([shape]) => shape)),
]
const SAME: Record<string, string> = { y: 'i', ä: 'e', ö: 'o', ü: 'u', é: 'e', è: 'e', á: 'a', à: 'a', ó: 'o', í: 'i' }

/** Seconds a syllable takes at speed 1, and the rests after a word and after marks. */
const SYLLABLE = 0.19
const RESTS: Record<string, number> = { ',': 0.22, ';': 0.3, ':': 0.3, '.': 0.42, '!': 0.42, '?': 0.42, '…': 0.6 }

/** A text as openings of the mouth, a syllable each: no sounds are made, the lips keep time. */
export function speechOf(text: string, from: number, speed = 1): Speech {
  if (!(typeof speed === 'number' && Number.isFinite(speed) && speed > 0)) {
    throw new Error(`Speech speed can not be ${speed}: write a number above 0 (1 is usual), or leave speed out`)
  }
  const sounds: Sound[] = []
  let at = from
  for (const word of text.toLowerCase().split(/\s+/).filter(Boolean)) {
    const letters = [...word]
    let shut = false
    let spoke = false
    for (let i = 0; i < letters.length; i++) {
      const letter = SAME[letters[i]!] ?? letters[i]!
      const mouth = VOWELS[letter]
      if (!mouth) {
        if ('mbp'.includes(letter)) shut = true
        continue
      }
      // Vowels in a row are one syllable, a little longer.
      let long = 1
      while (i + 1 < letters.length && VOWELS[SAME[letters[i + 1]!] ?? letters[i + 1]!]) {
        i++
        long = 1.35
      }
      const seconds = (SYLLABLE * long) / speed
      sounds.push({ from: at, to: at + seconds, mouth, shut })
      at += seconds
      shut = false
      spoke = true
    }
    // A word without a vowel ("hm", "pst", "3") is still a beat.
    if (!spoke && /[\p{L}\p{N}]/u.test(word)) {
      const seconds = SYLLABLE / speed
      sounds.push({ from: at, to: at + seconds, mouth: jaw(0.12), shut })
      at += seconds
    }
    at += (0.05 + (RESTS[word.at(-1)!] ?? 0)) / speed
  }
  return { from, to: Math.max(at, from), sounds }
}

/** Adds what the mouth does at a second to the amounts of the shapes. */
export function speak(speech: Speech, t: number, shapes: Float32Array): void {
  if (t < speech.from || t > speech.to) return
  for (const sound of speech.sounds) {
    if (t < sound.from - 0.06 || t > sound.to) continue
    if (t < sound.from) {
      if (sound.shut) shapes[PRESS] = Math.max(shapes[PRESS]!, 1 - (sound.from - t) / 0.06)
      continue
    }
    const u = (t - sound.from) / (sound.to - sound.from)
    // Open fast, close slower, and never quite shut inside a word.
    const open = Math.sin(Math.PI * u ** 0.7) ** 0.8
    for (const [shape, amount] of sound.mouth) shapes[shape] = Math.max(shapes[shape]!, amount * (0.15 + 0.85 * open))
  }
}
