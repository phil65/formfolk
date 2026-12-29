import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  FrontSide,
  MeshBasicMaterial,
  MeshToonMaterial,
  ShaderChunk,
  Vector3,
  Vector4,
  type WebGLRenderer,
} from 'three'
import type { MaterialKind, Part } from '../figure/types.js'

/**
 * What a colour is multiplied with where no light falls on it, in linear light: skin gets warm and rosy, cloth and hair
 * go towards blue-violet.
 */
const SHADE: Record<MaterialKind, readonly [number, number, number]> = {
  skin: [0.76, 0.5, 0.5],
  cloth: [0.36, 0.33, 0.52],
  leather: [0.36, 0.33, 0.52],
  hair: [0.4, 0.34, 0.52],
  eye: [1, 1, 1],
  tooth: [1, 1, 1],
}

/**
 * The share of the light below which a place is in the shade. Low on skin: a natural face has many small slopes, and each
 * would be a stain. Eyes and teeth never get there: a step across something so small is a stain as well.
 */
const EDGE: Record<MaterialKind, number> = { skin: 0.05, cloth: 0.36, leather: 0.36, hair: 0.36, eye: -1, tooth: -1 }

/** The ink takes this much of the part's colour, in linear light: nearly black, and still brown on skin. */
const INK = new Color(0.045, 0.035, 0.045)

/** The line is never thicker than this many metres on the figure: far away or on a small picture fingers stay fingers. */
const THICKEST = 0.004

/** Parts that lie inside a face or are a line themselves. */
const BARE = new Set(['tongue', 'mouth', 'lids', 'lashes', 'brows'])

/** Whether a part gets an outline. */
export const hasInk = ({ name, material: { kind } }: Part): boolean =>
  kind !== 'eye' && kind !== 'tooth' && !BARE.has(name)

/**
 * All lamps together make one step: what of their light arrives at a place, as a share of what would arrive if it faced
 * all of them and nothing stood between. The colours on both sides of the step get the same light, whatever way the
 * surface looks, so there is no gradient.
 */
const LIGHTS = /* glsl */ `
varying vec3 vViewPosition;
uniform vec3 toonShade;
uniform float toonEdge;
struct ToonMaterial { vec3 diffuseColor; };
float toonShadow = 1.0;
float toonArrives = 0.0;
float toonWhole = 0.0;
vec3 toonLamps = vec3( 0.0 );
void toonDirect( const in IncidentLight lamp, const in vec3 normal ) {
  float strength = luminance( lamp.color );
  toonArrives += strength * saturate( dot( normal, lamp.direction ) ) * toonShadow;
  toonWhole += strength;
  toonLamps += lamp.color;
  toonShadow = 1.0;
}
#define RE_Direct( lamp, position, normal, viewDir, clearcoatNormal, material, reflected ) toonDirect( lamp, normal )
#define RE_IndirectDiffuse( light, position, normal, viewDir, clearcoatNormal, material, reflected ) reflected.indirectDiffuse = light
`

/** three.js's own loop over the lamps, with their shadows kept apart from their colours and the sky the same all around. */
const LOOP = ShaderChunk.lights_fragment_begin
  .replace(/directLight\.color \*= (?=\( directLight\.visible)/g, 'toonShadow = ')
  .replace(
    'getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal )',
    '0.5 * ( hemisphereLights[ i ].skyColor + hemisphereLights[ i ].groundColor )',
  )

/** 0.7 of the lamps is what a side turned to them gets on average, so a figure is as light as with the usual material. */
const STEP = /* glsl */ `
float toonShare = toonWhole > 0.0 ? toonArrives / toonWhole : 1.0;
float toonSoft = clamp( fwidth( toonShare ), 0.001, 0.04 );
float toonLit = smoothstep( toonEdge - toonSoft, toonEdge + toonSoft, toonShare );
vec3 toonDark = diffuseColor.rgb * toonShade;
toonDark = max( mix( vec3( luminance( toonDark ) ), toonDark, 1.25 ), 0.0 );
// A little blue for colours that have none to keep: yellow would only get brown.
toonDark.b += 0.04 * luminance( diffuseColor.rgb );
reflectedLight.directDiffuse = mix( toonDark, diffuseColor.rgb, toonLit ) * RECIPROCAL_PI
  * ( irradiance + 0.7 * toonLamps );
`

/** Flat colour with one hard step from light to shade. */
export function paintOf(part: Part): MeshToonMaterial {
  const { kind, doubleSided } = part.material
  const paint = new MeshToonMaterial({ vertexColors: true, side: doubleSided ? DoubleSide : FrontSide })
  const toonShade = { value: new Color(...SHADE[kind]) }
  const toonEdge = { value: EDGE[kind] }
  paint.onBeforeCompile = (shader) => {
    shader.uniforms.toonShade = toonShade
    shader.uniforms.toonEdge = toonEdge
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_toon_pars_fragment>', LIGHTS)
      .replace('#include <lights_fragment_begin>', LOOP)
      .replace('#include <lights_fragment_end>', STEP)
  }
  paint.customProgramCacheKey = () => 'formfolk paint'
  return paint
}

/**
 * The back of a part pushed out along its normals, so that it shows as a line around it. `width` is in pixels as a page
 * counts them, in a render target in its own; how many metres that is where a vertex stands comes from the size of the drawing.
 */
export function inkOf(width: number): MeshBasicMaterial {
  // `shadowSide`: in a host that lets everything cast shadows the ink casts the same one as the paint.
  const ink = new MeshBasicMaterial({ vertexColors: true, color: INK, side: BackSide, shadowSide: BackSide })
  /** Metres for the line at a distance of 1, before the camera's angle. */
  const inkWidth = { value: 0 }
  const viewport = new Vector4()
  ink.onBeforeRender = (renderer: WebGLRenderer) => {
    // The pixel ratio is of the canvas only: a target is as large as it was made.
    const ratio = renderer.getRenderTarget() ? 1 : renderer.getPixelRatio()
    inkWidth.value = (2 * width * ratio) / renderer.getCurrentViewport(viewport).w
  }
  ink.onBeforeCompile = (shader) => {
    shader.uniforms.inkWidth = inkWidth
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', 'uniform float inkWidth;\nattribute vec3 inkNormal;\n#include <common>')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = inkNormal;')
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
  float inkHere = min( inkWidth * gl_Position.w / projectionMatrix[ 1 ][ 1 ], ${THICKEST} * length( modelMatrix[ 1 ].xyz ) );
  // Drawn from behind, a normal is turned around.
  float inkLong = length( transformedNormal );
  if ( inkLong > 0.0 ) mvPosition.xyz -= inkHere * transformedNormal / inkLong;
  gl_Position = projectionMatrix * mvPosition;
  // And a little back, so that the lines of what lies close under cloth or hair do not show through it: in depth only,
  // where it is in the picture stays.
  vec4 inkBack = projectionMatrix * vec4( mvPosition.xy, mvPosition.z - 0.4 * inkHere, 1.0 );
  gl_Position.z = inkBack.z / inkBack.w * gl_Position.w;`,
      )
  }
  ink.customProgramCacheKey = () => 'formfolk ink'
  return ink
}

/** For each vertex the first one with the same key. */
function firstWith(count: number, key: (v: number) => string): Uint32Array {
  const found = new Map<string, number>()
  return Uint32Array.from({ length: count }, (_, v) => {
    const own = key(v)
    if (!found.has(own)) found.set(own, v)
    return found.get(own)!
  })
}

/**
 * For each vertex the first one at its place: where an edge is hard, several share it. Those that a face shape moves
 * apart do not belong together, though they touch at rest.
 */
function firstAtPlace({ positions, shapes }: Part): Uint32Array {
  const count = positions.length / 3
  const place = (v: number) => `${positions[v * 3]},${positions[v * 3 + 1]},${positions[v * 3 + 2]}`
  const first = firstWith(count, place)
  const shared = new Uint8Array(count)
  first.forEach((one, v) => {
    if (one !== v) shared[one] = shared[v] = 1
  })
  if (!shared.includes(1)) return first
  const moves = new Map<number, string>()
  for (const { shape, vertices, deltas } of shapes) {
    vertices.forEach((v, i) => {
      const by = deltas.subarray(i * 3, i * 3 + 3)
      if (shared[v] && by.some((d) => d !== 0)) moves.set(v, `${moves.get(v) ?? ''} ${shape}:${by.join()}`)
    })
  }
  return moves.size ? firstWith(count, (v) => place(v) + (moves.get(v) ?? '')) : first
}

/**
 * Gives a geometry the directions its ink is pushed in, `inkNormal`: its normals, and at a hard edge the middle of those
 * that meet there, or the line would tear open. Answers what makes them again after the normals have changed, if
 * anything has to.
 */
function addInkNormals(geometry: BufferGeometry, first: Uint32Array): (() => void) | undefined {
  const normal = geometry.getAttribute('normal') as BufferAttribute
  if (first.every((one, v) => one === v)) {
    geometry.setAttribute('inkNormal', normal)
    return undefined
  }
  const ink = new BufferAttribute(new Float32Array(normal.array.length), 3)
  geometry.setAttribute('inkNormal', ink)
  const again = () => {
    const from = normal.array
    const sums = new Float32Array(from.length)
    first.forEach((at, v) => {
      for (let k = 0; k < 3; k++) sums[at * 3 + k]! += from[v * 3 + k]!
    })
    first.forEach((one, v) => {
      const at = one * 3
      // The two sides of a leaf have no middle: each keeps its own.
      const [list, i] = Math.hypot(sums[at]!, sums[at + 1]!, sums[at + 2]!) > 0.1 ? [sums, at] : [from, v * 3]
      ink.setXYZ(v, list[i]!, list[i + 1]!, list[i + 2]!)
    })
    ink.needsUpdate = true
  }
  again()
  return again
}

/**
 * Cloth ends somewhere: at a hem, at the front of an open coat. Seen from the front such a rim has no back to push out, so
 * it gets a band of its own that leads on from the rim in the direction of the cloth. Two vertices for each of the rim's:
 * one that stays, one that `inkNormal` pushes.
 */
function rimOf(
  geometry: BufferGeometry,
  part: Part,
  first: Uint32Array,
): { band: BufferGeometry; again(): void } | null {
  const { index } = part
  const count = part.positions.length / 3
  const key = (a: number, b: number) => first[a]! * count + first[b]!
  const ways = new Set<number>()
  for (let t = 0; t < index.length; t++) ways.add(key(index[t]!, index[t % 3 === 2 ? t - 2 : t + 1]!))
  /** Where a triangle has an edge that no other shares: from, to, and its third corner. */
  const rim: [number, number, number][] = []
  for (let t = 0; t < index.length; t++) {
    const start = t - (t % 3)
    const [a, b] = [index[t]!, index[start + ((t + 1) % 3)]!]
    if (first[a] !== first[b] && !ways.has(key(b, a))) rim.push([a, b, index[start + ((t + 2) % 3)]!])
  }
  if (!rim.length) return null
  const at = new Map<number, number>()
  for (const [a, b] of rim) for (const v of [a, b]) if (!at.has(first[v]!)) at.set(first[v]!, at.size)
  const band = new BufferGeometry()
  const twice = [...at.keys()].flatMap((v) => [v, v])
  for (const name of ['position', 'color', 'skinIndex', 'skinWeight']) {
    const from = geometry.getAttribute(name) as BufferAttribute
    const size = from.itemSize
    const Kind = from.array.constructor as Float32ArrayConstructor
    band.setAttribute(
      name,
      new BufferAttribute(Kind.from(twice.flatMap((v) => [...from.array.slice(v * size, (v + 1) * size)])), size),
    )
  }
  const out = new BufferAttribute(new Float32Array(twice.length * 3), 3)
  band.setAttribute('inkNormal', out)
  // Both ways round: the band is seen from both sides, and ink draws only what is turned away.
  band.setIndex(
    rim.flatMap(([a, b]) => {
      const [i, j] = [at.get(first[a]!)! * 2, at.get(first[b]!)! * 2]
      return [i, j, j + 1, i, j + 1, i + 1, i, j + 1, j, i, i + 1, j + 1]
    }),
  )
  const again = () => {
    const from = geometry.getAttribute('position') as BufferAttribute
    const to = band.getAttribute('position') as BufferAttribute
    twice.forEach((v, i) => to.setXYZ(i, from.getX(v), from.getY(v), from.getZ(v)))
    out.array.fill(0)
    const [p, q, r] = [new Vector3(), new Vector3(), new Vector3()]
    for (const [a, b, c] of rim) {
      const along = q.fromBufferAttribute(from, b).sub(p.fromBufferAttribute(from, a)).normalize()
      // Away from the third corner, at right angles to the edge.
      const away = p.sub(r.fromBufferAttribute(from, c))
      away.addScaledVector(along, -away.dot(along)).normalize()
      for (const v of [a, b]) {
        const i = at.get(first[v]!)! * 2 + 1
        out.setXYZ(i, out.getX(i) + away.x, out.getY(i) + away.y, out.getZ(i) + away.z)
      }
    }
    to.needsUpdate = out.needsUpdate = true
  }
  again()
  return { band, again }
}

/** The shapes to draw with ink for a part, and what makes them follow its face shapes. */
export function inkShapes(geometry: BufferGeometry, part: Part): { shapes: BufferGeometry[]; again(): void } {
  const first = firstAtPlace(part)
  const normals = addInkNormals(geometry, first)
  const rim = part.material.doubleSided ? rimOf(geometry, part, first) : null
  return {
    shapes: rim ? [geometry, rim.band] : [geometry],
    again() {
      normals?.()
      rim?.again()
    },
  }
}
