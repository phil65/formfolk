// Trial of 2026-12-30 (docs/ideas.md, "Clips"): a clip of Booca All Sports as poses of a formfolk figure. Not code to
// take over. Prints how far a standing toe slides, in the source and on three figures:
//   BOOCA=<clone of github.com/marcohildebrandmh-ops/booca-all-sports> bun docs/evidence/clip-retarget.ts kniebeuge tennis
import { buildFigure, readModel } from '../../src/index.js'
import { between, inverse, times, turned, sub, unit, cross, about } from '../../src/figure/math.js'
import { jointsOf, restPose } from '../../src/figure/pose.js'
import type { Figure, Pose, Quat, Vec3, JointName } from '../../src/figure/types.js'

export interface Rig {
  names: string[]
  parent: number[]
  offset: Vec3[]
  rest: Vec3[]
}
export function readRig(glb: Uint8Array): Rig {
  const n = new DataView(glb.buffer, glb.byteOffset).getUint32(12, true)
  const nodes = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n))).nodes.slice(0, 66)
  const parent = nodes.map(() => -1)
  nodes.forEach((x: any, i: number) =>
    (x.children ?? []).forEach((c: number) => {
      if (c < 66) parent[c] = i
    }),
  )
  const offset = nodes.map((x: any) => x.translation as Vec3)
  const rest: Vec3[] = []
  const at = (i: number): Vec3 =>
    (rest[i] ??= parent[i]! < 0 ? offset[i]! : (at(parent[i]!).map((v, k) => v + offset[i]![k]!) as any))
  nodes.forEach((_: unknown, i: number) => at(i))
  return { names: nodes.map((x: any) => x.name.slice(2)), parent, offset, rest }
}
export interface Clip {
  n: number
  head: any
  turns: Quat[][]
  root: Vec3[]
  ball: Vec3[]
}
/** World turns away from the T-pose, for each frame and joint. */
export function readClip(b: Uint8Array, rig: Rig): Clip {
  const v = new DataView(b.buffer, b.byteOffset)
  const hl = v.getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + hl)))
  let o = 4 + hl
  const { n, frei, fest } = head
  const q = (): Quat => {
    const r = [0, 2, 4, 6].map((d) => v.getInt16(o + d, true) / 32767) as any
    o += 8
    const l = Math.hypot(...r) || 1
    return r.map((x: number) => x / l) as Quat
  }
  const local: Quat[][] = Array.from({ length: n }, () => Array(66))
  for (let f = 0; f < n; f++) for (const j of frei) local[f]![j] = q()
  const still = fest.map(() => q())
  for (let f = 0; f < n; f++) fest.forEach((j: number, k: number) => (local[f]![j] = still[k]))
  o += (4 - ((o - 4 - hl) % 4)) % 4
  const vec = (): Vec3 => {
    const r: Vec3 = [v.getFloat32(o, true), v.getFloat32(o + 4, true), v.getFloat32(o + 8, true)]
    o += 12
    return r
  }
  const root = Array.from({ length: n }, vec)
  const ball = head.ding.length ? Array.from({ length: n }, vec) : []
  const turns = local.map((l) => {
    const W: Quat[] = []
    const w = (i: number): Quat => (W[i] ??= rig.parent[i]! < 0 ? l[i]! : times(w(rig.parent[i]!), l[i]!))
    l.forEach((_, i) => w(i))
    return W
  })
  return { n, head, turns, root, ball }
}
export function sourcePlaces(rig: Rig, clip: Clip, f: number): Vec3[] {
  const P: Vec3[] = []
  const at = (i: number): Vec3 =>
    (P[i] ??=
      rig.parent[i]! < 0
        ? clip.root[f]!
        : (at(rig.parent[i]!).map((x, k) => x + turned(clip.turns[f]![rig.parent[i]!]!, rig.offset[i]!)[k]!) as any))
  rig.names.forEach((_, i) => at(i))
  return P
}
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1)
/** target joint -> [source joint, target child, source child] */
const MAP: Record<string, [string, string?, string?]> = {
  hips: ['Hips'],
  spine_1: ['Spine'],
  spine_2: ['Spine1'],
  spine_3: ['Spine2'],
  neck: ['Neck'],
  head: ['Head'],
}
for (const s of ['left', 'right']) {
  const S = cap(s)
  MAP[`${s}_shoulder`] = [`${S}Shoulder`]
  MAP[`${s}_arm`] = [`${S}ArmTw`, `${s}_elbow`, `${S}ForeArm`]
  MAP[`${s}_elbow`] = [`${S}ForeArm`, `${s}_hand`, `${S}Hand`]
  MAP[`${s}_hand`] = [`${S}Hand`]
  MAP[`${s}_leg`] = [`${S}UpLeg`, `${s}_knee`, `${S}Leg`]
  MAP[`${s}_knee`] = [`${S}Leg`, `${s}_foot`, `${S}Foot`]
  MAP[`${s}_foot`] = [`${S}Foot`]
  MAP[`${s}_toe_base`] = [`${S}ToeBase`]
  for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb'])
    for (const n of [1, 2, 3])
      MAP[`${s}_hand_${f}_${n}`] = [
        `${S}Hand${cap(f)}${n}`,
        `${s}_hand_${f}_${n + 1}`,
        n < 3 ? `${S}Hand${cap(f)}${n + 1}` : undefined,
      ]
}
/** The turn that brings a frame (x along a, y towards b) onto another. */
function frameTurn(a: Vec3, b: Vec3, c: Vec3, d: Vec3): Quat {
  const first = between(unit(a), unit(c))
  const y0 = turned(first, b),
    x = unit(c)
  const flat = (v: Vec3): Vec3 => unit(sub(v, x.map((k) => k * (v[0] * x[0] + v[1] * x[1] + v[2] * x[2])) as Vec3))
  const p = flat(y0),
    q = flat(d)
  const cr = cross(p, q)
  const angle = Math.atan2(cr[0] * x[0] + cr[1] * x[1] + cr[2] * x[2], p[0] * q[0] + p[1] * q[1] + p[2] * q[2])
  return times(about(x, (angle * 180) / Math.PI), first)
}
export function retarget(figure: Figure, rig: Rig, clip: Clip, f: number): Pose {
  const { joints } = figure.skeleton
  const T = (n: string) => joints.findIndex((j) => j.name === n)
  const S = (n: string) => rig.names.indexOf(n)
  const pose = restPose(figure)
  const bone = (a: string, b: string) => sub(joints[T(b)]!.rest, joints[T(a)]!.rest)
  const sbone = (a: string, b: string) => sub(rig.rest[S(b)]!, rig.rest[S(a)]!)
  const W: Quat[] = []
  const handAlign: Record<string, Quat> = {}
  for (const s of ['left', 'right']) {
    const C = cap(s)
    handAlign[s] = frameTurn(
      bone(`${s}_hand`, `${s}_hand_middle_1`),
      bone(`${s}_hand_pinky_1`, `${s}_hand_index_1`),
      sbone(`${C}Hand`, `${C}HandMiddle1`),
      sbone(`${C}HandPinky1`, `${C}HandIndex1`),
    )
  }
  joints.forEach((joint, j) => {
    const up = joint.parent < 0 ? ([0, 0, 0, 1] as Quat) : W[joint.parent]!
    const m = MAP[joint.name]
    if (!m || S(m[0]) < 0) {
      W[j] = up
      return
    }
    const src = clip.turns[f]![S(m[0])]!
    const side = joint.name.split('_')[0]!
    let align: Quat = [0, 0, 0, 1]
    if (joint.name.endsWith('_hand')) align = handAlign[side]!
    else if (joint.name.includes('_hand_')) {
      const a = handAlign[side]!
      align = a
      if (m[1] && m[2] && T(m[1]) >= 0)
        align = times(between(turned(a, unit(bone(joint.name, m[1]))), unit(sbone(m[0], m[2]))), a)
    } else if (m[1] && m[2]) align = between(unit(bone(joint.name, m[1])), unit(sbone(m[0], m[2])))
    W[j] = times(src, align)
    if (joint.name.endsWith('_elbow')) {
      // Half of the hand's twist goes into the forearm.
      const h = times(clip.turns[f]![S(`${cap(side)}Hand`)]!, handAlign[side]!)
      const rel = times(inverse(W[j]!), h)
      const ax = unit(bone(joint.name, `${side}_hand`))
      const sgn = rel[3] < 0 ? -1 : 1
      const tw = 2 * Math.atan2(sgn * (rel[0] * ax[0] + rel[1] * ax[1] + rel[2] * ax[2]), sgn * rel[3])
      W[j] = times(W[j]!, about(ax, ((tw / 2) * 180) / Math.PI))
    }
    pose.turns.set(times(inverse(up), W[j]!), j * 4)
  })
  const scale = legOf(figure) / sourceLeg(rig)
  const hip = joints[0]!.rest
  // Hips by the legs' length, from the floor under the ankle up.
  const r = clip.root[f]!
  const [ha, sa] = [joints[T('left_foot')]!.rest[1], rig.rest[S('LeftFoot')]![1]]
  const off = hip[1] - joints[T('left_leg')]!.rest[1],
    soff = rig.rest[0]![1] - rig.rest[S('LeftUpLeg')]![1]
  pose.root = [r[0] * scale, (r[1] - sa - soff) * scale + ha + off, r[2] * scale] as Vec3
  return pose
}
const len = (v: Vec3) => Math.hypot(...v)
export const legOf = (figure: Figure) => {
  const J = (n: string) => figure.skeleton.joints.find((j) => j.name === n)!.rest
  return len(sub(J('left_leg'), J('left_knee'))) + len(sub(J('left_knee'), J('left_foot')))
}
export const sourceLeg = (rig: Rig) => {
  const J = (n: string) => rig.rest[rig.names.indexOf(n)]!
  return len(sub(J('LeftUpLeg'), J('LeftLeg'))) + len(sub(J('LeftLeg'), J('LeftFoot')))
}

if (import.meta.main) {
  const B = process.env.BOOCA!
  const bytes = async (p: string) => new Uint8Array(await Bun.file(p).arrayBuffer())
  const rig = readRig(await bytes(`${B}/app/a/muskel/muskel.glb`))
  const model = await readModel(await bytes(`${import.meta.dir}/../../data/body.bin`))
  for (const [who, person] of Object.entries({
    usual: {},
    small: { body: { build: 'woman', height: 1.55 } },
    tall: { body: { build: 'man', height: 1.95 } },
  })) {
    const figure = buildFigure(person as any, model)
    const J = (n: string) => figure.skeleton.joints.findIndex((j) => j.name === n)
    console.log(`${who}: leg ${legOf(figure).toFixed(3)} m, source ${sourceLeg(rig).toFixed(3)} m`)
    for (const key of process.argv.slice(2)) {
      const clip = readClip(await bytes(`${B}/app/a/clips/${key}.bin`), rig)
      let slide = 0,
        from = 0,
        low = 9,
        ms = 0
      const src = Array.from({ length: clip.n }, (_, f) => sourcePlaces(rig, clip, f))
      const t0 = performance.now()
      const out = src.map((_, f) => jointsOf(figure, retarget(figure, rig, clip, f)))
      ms = (performance.now() - t0) / clip.n
      for (const [s, t] of [
        ['LeftToeBase', 'left_toe_base'],
        ['RightToeBase', 'right_toe_base'],
      ] as const) {
        const a = rig.names.indexOf(s),
          b = J(t)
        const rest = figure.skeleton.joints[b]!.rest[1]
        let start = -1
        for (let f = 1; f <= clip.n; f++) {
          const still =
            f < clip.n &&
            Math.hypot(...[0, 1, 2].map((k) => src[f]![a]![k]! - src[f - 1]![a]![k]!)) < 0.004 &&
            src[f]![a]![1] < 0.06
          if (still && start < 0) start = f
          if (!still && start >= 0) {
            if (f - start > 6) {
              const d = (P: (g: number) => number[]) => {
                let m = 0
                for (let g = start; g < f; g++)
                  m = Math.max(m, Math.hypot(P(g)[0]! - P(start)[0]!, P(g)[2]! - P(start)[2]!))
                return m * 100
              }
              slide = Math.max(
                slide,
                d((g) => [...out[g]!.slice(b * 3, b * 3 + 3)]),
              )
              from = Math.max(
                from,
                d((g) => src[g]![a]!),
              )
              for (let g = start; g < f; g++) low = Math.min(low, (out[g]![b * 3 + 1]! - rest) * 100)
            }
            start = -1
          }
        }
      }
      console.log(
        `  ${key}: ${(clip.n / 60).toFixed(1)} s, standing toe slides ${from.toFixed(1)} cm in source, ${slide.toFixed(1)} cm here, lowest ${low.toFixed(1)} cm against rest, ${ms.toFixed(2)} ms a pose`,
      )
    }
  }
}
