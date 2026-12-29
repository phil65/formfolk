/** Written by `bun scripts/format.ts` from examples/*.person.yaml. */
import type { Person } from './types.js'

export interface Example {
  /** `anna`. */
  name: string
  /** `anna.person.yaml`. */
  file: string
  /** Who it is, in a sentence. */
  about: string
  /** The file as it is. */
  text: string
}

/** People that show the format at work, each valid. */
export const EXAMPLES: readonly Example[] = [
  {
    name: 'anna',
    file: 'anna.person.yaml',
    about: 'Anna: a woman of average height in a red shirt, with a brown bob and blue-grey eyes.',
    text: `# Anna: a woman of average height in a red shirt, with a brown bob and blue-grey eyes.
name: Anna
body: { build: woman, height: 1.68, waist: 0.74 }
face: { nose: { width: -0.5 }, jaw: { width: 0.8 }, eyes: { color: "#5b7f95" } }
skin: { color: "#d9a07e" }
hair: { style: bob, color: "#5a3825", part: left }
wear:
  - { kind: shirt, sleeves: 0.35, color: "#c8553d" }
  - { kind: trousers, color: "#2f3e55" }
  - { kind: shoes, color: "#e8e4da" }
`,
  },
  {
    name: 'bruno',
    file: 'bruno.person.yaml',
    about: 'Bruno: a tall, heavy man with a buzz cut, in a loose green sweater and boots.',
    text: `# Bruno: a tall, heavy man with a buzz cut, in a loose green sweater and boots.
name: Bruno
body: { build: man, height: 1.92, chest: 1.18, waist: 1.15, shoulders: 0.56 }
face:
  shape: { width: 1.2 }
  jaw: { width: 1.5, chin: 0.6 }
  nose: { width: 1, length: 0.5 }
  brows: { thick: 1.4, height: -0.6 }
skin: { color: "#c98f6b", blush: 0.5 }
hair: { style: buzz, color: "#2b2420" }
wear:
  - { kind: sweater, color: "#4f6b4a", fit: 0.6 }
  - { kind: trousers, color: "#3a3d42", fit: 0.5 }
  - { kind: boots, color: "#4a3324", shaft: 0.2 }
manner: calm
`,
  },
  {
    name: 'carla',
    file: 'carla.person.yaml',
    about:
      'Carla: a tall, dark-skinned woman who walks proudly, hair in a bun, a white shirt in a long skirt, high boots.',
    text: `# Carla: a tall, dark-skinned woman who walks proudly, hair in a bun, a white shirt in a long skirt, high boots.
name: Carla
body: { build: woman, height: 1.8, waist: 0.7, hip: 1.02, inseam: 0.87 }
face:
  shape: { length: 0.6 }
  jaw: { chin: 0.5, width: -0.4 }
  cheeks: { width: 1 }
  mouth: { full: 1.4, color: "#7a3b35" }
  eyes: { color: "#3b2a1e", apart: 0.3 }
skin: { color: "#7a4f38", blush: 0.2 }
hair: { style: bun, volume: 0.6, color: "#17120f" }
wear:
  - { kind: shirt, sleeves: 0.6, neck: collar, fit: 0.2, color: "#f4f2ec" }
  - { kind: skirt, length: 0.85, flare: 0.3, color: "#7a2e35" }
  - { kind: boots, shaft: 0.8, color: "#1c1c1c", soleHeight: 0.04 }
manner: proud
`,
  },
  {
    name: 'gus',
    file: 'gus.person.yaml',
    about: 'Gus: a stocky cartoon man, bald, with a plain round face, big hands and feet, in an orange jacket.',
    text: `# Gus: a stocky cartoon man, bald, with a plain round face, big hands and feet, in an orange jacket.
name: Gus
body: { build: man, height: 1.66, waist: 1.08, chest: 1.1, neck: 0.44 }
style: { head: 1.25, eyes: 1.2, hands: 1.4, feet: 1.4, plain: 0.85 }
face:
  shape: { width: 1.5 }
  cheeks: { full: 1.6 }
  nose: { width: 1.4, depth: 0.8 }
  brows: { thick: 1.8, color: "#3a2c25" }
skin: { color: "#b97a56" }
hair: { style: bald }
wear:
  - { kind: shirt, sleeves: 1, color: "#efe6d0" }
  - { kind: jacket, color: "#e08a2c", fit: 0.5 }
  - { kind: trousers, color: "#4a6584", fit: 0.6 }
  - { kind: boots, color: "#3a2c25", shaft: 0.3, soleHeight: 0.035 }
manner: proud
`,
  },
  {
    name: 'lotte',
    file: 'lotte.person.yaml',
    about:
      'Lotte: a puppet, not a natural body: a small, round gardener with a ponytail, in a green jacket and red boots.',
    text: `# Lotte: a puppet, not a natural body: a small, round gardener with a ponytail, in a green jacket and red boots.
name: Lotte
look: puppet
body: { build: woman, height: 1.58, waist: 0.86 }
face:
  cheeks: { full: 1 }
  nose: { length: -0.6 }
  eyes: { size: 0.4, color: "#4a6b3c" }
skin: { color: "#c68a5e", blush: 0.6 }
hair: { style: ponytail, length: 0.6, volume: 0.6, color: "#6a2f1c" }
wear:
  - { kind: shirt, sleeves: 1, color: "#f0d9a8" }
  - { kind: jacket, open: true, length: 0.5, color: "#4d7a52" }
  - { kind: trousers, length: 0.9, color: "#41506b" }
  - { kind: boots, shaft: 0.4, color: "#b8352f" }
manner: lively
`,
  },
  {
    name: 'mei',
    file: 'mei.person.yaml',
    about: 'Mei: a small, slim woman with long black hair, in a yellow shirt, a skirt and sandals; she walks lively.',
    text: `# Mei: a small, slim woman with long black hair, in a yellow shirt, a skirt and sandals; she walks lively.
name: Mei
body: { build: woman, height: 1.54, chest: 0.8, waist: 0.62, hip: 0.86 }
face:
  shape: { width: -0.4, length: -0.5 }
  cheeks: { full: 0.8 }
  eyes: { size: 0.6, tilt: 0.8, color: "#3b2a1e" }
  nose: { length: -0.8, depth: -0.7 }
  mouth: { full: 0.5, color: "#b5524a" }
skin: { color: "#e3b48d" }
hair: { style: long, length: 0.8, part: middle, color: "#1f1a18" }
wear:
  - { kind: shirt, sleeves: 0, neck: v, color: "#e8c547" }
  - { kind: skirt, length: 0.45, flare: 0.6, color: "#2f7f7b" }
  - { kind: sandals, color: "#8a6a4a" }
manner: lively
`,
  },
  {
    name: 'pip',
    file: 'pip.person.yaml',
    about: 'Pip: a cartoon hero with a big head, very large eyes and red curls, in a blue roll-neck sweater.',
    text: `# Pip: a cartoon hero with a big head, very large eyes and red curls, in a blue roll-neck sweater.
name: Pip
body: { height: 1.5, waist: 0.66 }
style: { head: 1.45, eyes: 1.6, hands: 1.2, feet: 1.25, plain: 0.6 }
face:
  eyes: { apart: 0.4, color: "#4f8a4b" }
  nose: { length: -1.2, width: -0.6 }
  mouth: { width: 0.8 }
skin: { color: "#f0c4a0", blush: 0.7 }
hair: { style: curls, volume: 0.9, color: "#b5562a" }
wear:
  - { kind: sweater, neck: roll, color: "#3b6ea5" }
  - { kind: trousers, length: 0.6, color: "#77783c" }
  - { kind: shoes, color: "#c0392b", soleHeight: 0.04 }
manner: lively
`,
  },
  {
    name: 'stranger',
    file: 'stranger.person.yaml',
    about: 'A stranger: only a seed. Body and face follow from it; another number is another person.',
    text: `# A stranger: only a seed. Body and face follow from it; another number is another person.
seed: 7
`,
  },
  {
    name: 'walter',
    file: 'walter.person.yaml',
    about:
      'Walter: an older-looking, tired man: thin grey hair with a side part, pale skin, a long open jacket over a shirt.',
    text: `# Walter: an older-looking, tired man: thin grey hair with a side part, pale skin, a long open jacket over a shirt.
name: Walter
body: { build: man, height: 1.71, waist: 0.98, shoulders: 0.43, chest: 0.96 }
face:
  shape: { length: 0.8 }
  cheeks: { full: -1.4 }
  jaw: { height: 0.6 }
  nose: { length: 1.2 }
  ears: { size: 1.3 }
  mouth: { full: -1, color: "#a8776c" }
  eyes: { size: -0.6, color: "#7d8a92" }
  brows: { height: -0.5, color: "#b9b6ae" }
skin: { color: "#dcb8a0", blush: 0.1 }
hair: { style: side, length: 0.3, volume: 0.15, part: right, color: "#c9c6bf" }
wear:
  - { kind: shirt, sleeves: 1, neck: collar, color: "#d8d3c6" }
  - { kind: jacket, open: true, length: 0.7, fit: 0.6, color: "#8b8778" }
  - { kind: trousers, fit: 0.5, color: "#6b6558" }
  - { kind: shoes, color: "#5a4632", soleColor: "#3a2c25" }
manner: tired
`,
  },
]

/** The same people as data, in this order. */
export const EXAMPLE_PEOPLE: readonly Person[] = JSON.parse(`[
{"name":"Anna","body":{"build":"woman","height":1.68,"waist":0.74},"face":{"nose":{"width":-0.5},"jaw":{"width":0.8},"eyes":{"color":"#5b7f95"}},"skin":{"color":"#d9a07e"},"hair":{"style":"bob","color":"#5a3825","part":"left"},"wear":[{"kind":"shirt","sleeves":0.35,"color":"#c8553d"},{"kind":"trousers","color":"#2f3e55"},{"kind":"shoes","color":"#e8e4da"}]},
{"name":"Bruno","body":{"build":"man","height":1.92,"chest":1.18,"waist":1.15,"shoulders":0.56},"face":{"shape":{"width":1.2},"jaw":{"width":1.5,"chin":0.6},"nose":{"width":1,"length":0.5},"brows":{"thick":1.4,"height":-0.6}},"skin":{"color":"#c98f6b","blush":0.5},"hair":{"style":"buzz","color":"#2b2420"},"wear":[{"kind":"sweater","color":"#4f6b4a","fit":0.6},{"kind":"trousers","color":"#3a3d42","fit":0.5},{"kind":"boots","color":"#4a3324","shaft":0.2}],"manner":"calm"},
{"name":"Carla","body":{"build":"woman","height":1.8,"waist":0.7,"hip":1.02,"inseam":0.87},"face":{"shape":{"length":0.6},"jaw":{"chin":0.5,"width":-0.4},"cheeks":{"width":1},"mouth":{"full":1.4,"color":"#7a3b35"},"eyes":{"color":"#3b2a1e","apart":0.3}},"skin":{"color":"#7a4f38","blush":0.2},"hair":{"style":"bun","volume":0.6,"color":"#17120f"},"wear":[{"kind":"shirt","sleeves":0.6,"neck":"collar","fit":0.2,"color":"#f4f2ec"},{"kind":"skirt","length":0.85,"flare":0.3,"color":"#7a2e35"},{"kind":"boots","shaft":0.8,"color":"#1c1c1c","soleHeight":0.04}],"manner":"proud"},
{"name":"Gus","body":{"build":"man","height":1.66,"waist":1.08,"chest":1.1,"neck":0.44},"style":{"head":1.25,"eyes":1.2,"hands":1.4,"feet":1.4,"plain":0.85},"face":{"shape":{"width":1.5},"cheeks":{"full":1.6},"nose":{"width":1.4,"depth":0.8},"brows":{"thick":1.8,"color":"#3a2c25"}},"skin":{"color":"#b97a56"},"hair":{"style":"bald"},"wear":[{"kind":"shirt","sleeves":1,"color":"#efe6d0"},{"kind":"jacket","color":"#e08a2c","fit":0.5},{"kind":"trousers","color":"#4a6584","fit":0.6},{"kind":"boots","color":"#3a2c25","shaft":0.3,"soleHeight":0.035}],"manner":"proud"},
{"name":"Lotte","look":"puppet","body":{"build":"woman","height":1.58,"waist":0.86},"face":{"cheeks":{"full":1},"nose":{"length":-0.6},"eyes":{"size":0.4,"color":"#4a6b3c"}},"skin":{"color":"#c68a5e","blush":0.6},"hair":{"style":"ponytail","length":0.6,"volume":0.6,"color":"#6a2f1c"},"wear":[{"kind":"shirt","sleeves":1,"color":"#f0d9a8"},{"kind":"jacket","open":true,"length":0.5,"color":"#4d7a52"},{"kind":"trousers","length":0.9,"color":"#41506b"},{"kind":"boots","shaft":0.4,"color":"#b8352f"}],"manner":"lively"},
{"name":"Mei","body":{"build":"woman","height":1.54,"chest":0.8,"waist":0.62,"hip":0.86},"face":{"shape":{"width":-0.4,"length":-0.5},"cheeks":{"full":0.8},"eyes":{"size":0.6,"tilt":0.8,"color":"#3b2a1e"},"nose":{"length":-0.8,"depth":-0.7},"mouth":{"full":0.5,"color":"#b5524a"}},"skin":{"color":"#e3b48d"},"hair":{"style":"long","length":0.8,"part":"middle","color":"#1f1a18"},"wear":[{"kind":"shirt","sleeves":0,"neck":"v","color":"#e8c547"},{"kind":"skirt","length":0.45,"flare":0.6,"color":"#2f7f7b"},{"kind":"sandals","color":"#8a6a4a"}],"manner":"lively"},
{"name":"Pip","body":{"height":1.5,"waist":0.66},"style":{"head":1.45,"eyes":1.6,"hands":1.2,"feet":1.25,"plain":0.6},"face":{"eyes":{"apart":0.4,"color":"#4f8a4b"},"nose":{"length":-1.2,"width":-0.6},"mouth":{"width":0.8}},"skin":{"color":"#f0c4a0","blush":0.7},"hair":{"style":"curls","volume":0.9,"color":"#b5562a"},"wear":[{"kind":"sweater","neck":"roll","color":"#3b6ea5"},{"kind":"trousers","length":0.6,"color":"#77783c"},{"kind":"shoes","color":"#c0392b","soleHeight":0.04}],"manner":"lively"},
{"seed":7},
{"name":"Walter","body":{"build":"man","height":1.71,"waist":0.98,"shoulders":0.43,"chest":0.96},"face":{"shape":{"length":0.8},"cheeks":{"full":-1.4},"jaw":{"height":0.6},"nose":{"length":1.2},"ears":{"size":1.3},"mouth":{"full":-1,"color":"#a8776c"},"eyes":{"size":-0.6,"color":"#7d8a92"},"brows":{"height":-0.5,"color":"#b9b6ae"}},"skin":{"color":"#dcb8a0","blush":0.1},"hair":{"style":"side","length":0.3,"volume":0.15,"part":"right","color":"#c9c6bf"},"wear":[{"kind":"shirt","sleeves":1,"neck":"collar","color":"#d8d3c6"},{"kind":"jacket","open":true,"length":0.7,"fit":0.6,"color":"#8b8778"},{"kind":"trousers","fit":0.5,"color":"#6b6558"},{"kind":"shoes","color":"#5a4632","soleColor":"#3a2c25"}],"manner":"tired"}
]`)
