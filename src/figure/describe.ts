import { MEASURES } from '../model/names.js'
import { PUPPET } from '../puppet/look.js'
import { SHOWN_MEASURES } from '../puppet/sizes.js'
import type { Figure } from './types.js'

const cm = (metres: number) => `${(metres * 100).toFixed(1)} cm`

/** A figure in words, for an agent: its measures, what it is made of and how large that is. */
export function describeFigure(figure: Figure): string {
  const { measures } = figure
  const puppet = figure.model === PUPPET
  const who = puppet ? (figure.name ? `${figure.name}, a puppet` : 'A puppet') : (figure.name ?? 'A person')
  const triangles = (index: Uint32Array) => index.length / 3
  // What a figure has no place for is left out: one drawn by a program may have no trunk to lay a tape around.
  const sizes = (puppet ? SHOWN_MEASURES : MEASURES)
    .filter((name) => name !== 'height' && measures[name] > 0)
    .map((name) => `${name} ${cm(measures[name])}`)
  const lines = [
    `${who}, ${measures.height.toFixed(2)} m tall, eyes at ${measures.eyeHeight.toFixed(2)} m` +
      (measures.soleHeight ? `, on soles of ${cm(measures.soleHeight)}` : ', barefoot') +
      `; walks ${figure.manner}.`,
    // A puppet only leans towards the measures in its text: 74 cm of waist are not what a tape around it says.
    ...(sizes.length
      ? [`${puppet ? 'Its own measures, not those of the text' : 'Measures'}: ${sizes.join(', ')}.`]
      : []),
    `Parts: ${figure.parts.map((part) => `${part.name} (${triangles(part.index)} triangles)`).join(', ')}; ${figure.parts.reduce((sum, part) => sum + triangles(part.index), 0)} triangles in all.`,
  ]
  return lines.join('\n')
}
