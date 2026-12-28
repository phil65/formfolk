/**
 * A mesh on the skin while it is cut: every vertex is a point of one skin triangle, given as shares of up to three
 * skin vertices, so positions, weights and face shapes can be mixed for it later.
 */
export interface Cloth {
  /** Three skin vertices a vertex. */
  skin: number[]
  /** Their shares, sum 1; an unused place has 0. */
  share: number[]
  index: number[]
  /** For each triangle the skin triangle it is a piece of. */
  source: number[]
}

/** The skin triangles of a list as cloth. */
export function clothOf(skinIndex: Uint32Array, triangles: readonly number[]): Cloth {
  const cloth: Cloth = { skin: [], share: [], index: [], source: [] }
  const at = new Map<number, number>()
  for (const t of triangles) {
    for (let k = 0; k < 3; k++) {
      const v = skinIndex[t * 3 + k]!
      let mine = at.get(v)
      if (mine === undefined) {
        at.set(v, (mine = cloth.skin.length / 3))
        cloth.skin.push(v, v, v)
        cloth.share.push(1, 0, 0)
      }
      cloth.index.push(mine)
    }
    cloth.source.push(t)
  }
  return cloth
}

/** What a field over the skin is at a vertex of the cloth. */
export function valueAt(cloth: Cloth, field: ArrayLike<number>, vertex: number): number {
  let sum = 0
  for (let k = 0; k < 3; k++) {
    const share = cloth.share[vertex * 3 + k]!
    if (share !== 0) sum += share * field[cloth.skin[vertex * 3 + k]!]!
  }
  return sum
}

/** A new vertex between two of the cloth, `t` of the way from `a` to `b`. */
function between(from: Cloth, a: number, b: number, t: number, to: Cloth): number {
  const parts = new Map<number, number>()
  for (const [vertex, weight] of [
    [a, 1 - t],
    [b, t],
  ] as const) {
    for (let k = 0; k < 3; k++) {
      const share = from.share[vertex * 3 + k]! * weight
      if (share !== 0) parts.set(from.skin[vertex * 3 + k]!, (parts.get(from.skin[vertex * 3 + k]!) ?? 0) + share)
    }
  }
  // Both lie in one skin triangle, so there are three at most; rounding may leave a fourth with next to nothing.
  const kept = [...parts].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 3)
  const sum = kept.reduce((total, [, share]) => total + share, 0)
  const mine = to.skin.length / 3
  for (let k = 0; k < 3; k++) {
    to.skin.push(kept[k]?.[0] ?? kept[0]![0])
    to.share.push((kept[k]?.[1] ?? 0) / sum)
  }
  return mine
}

/**
 * The part of the cloth where a field over the skin is above 0. Triangles across the border are cut where the field,
 * taken as linear along their edges, is 0; the two triangles at an edge get the same new vertex.
 */
export function clip(cloth: Cloth, field: ArrayLike<number>): Cloth {
  const count = cloth.skin.length / 3
  const value = Float64Array.from({ length: count }, (_, v) => valueAt(cloth, field, v))
  const out: Cloth = { skin: [], share: [], index: [], source: [] }
  const kept = new Int32Array(count).fill(-1)
  const keep = (v: number): number => {
    if (kept[v]! < 0) {
      kept[v] = out.skin.length / 3
      for (let k = 0; k < 3; k++) {
        out.skin.push(cloth.skin[v * 3 + k]!)
        out.share.push(cloth.share[v * 3 + k]!)
      }
    }
    return kept[v]!
  }
  const cuts = new Map<number, number>()
  /** The point between an inside and an outside vertex where the field is 0. */
  const cut = (inside: number, outside: number): number => {
    const key = Math.min(inside, outside) * count + Math.max(inside, outside)
    let mine = cuts.get(key)
    if (mine === undefined) {
      const t = value[inside]! / (value[inside]! - value[outside]!)
      cuts.set(key, (mine = between(cloth, inside, outside, t, out)))
    }
    return mine
  }
  for (let t = 0; t < cloth.index.length; t += 3) {
    const corners = [cloth.index[t]!, cloth.index[t + 1]!, cloth.index[t + 2]!]
    const inside = corners.map((v) => value[v]! > 0)
    const many = inside.filter(Boolean).length
    if (many === 0) continue
    const source = cloth.source[t / 3]!
    if (many === 3) {
      out.index.push(keep(corners[0]!), keep(corners[1]!), keep(corners[2]!))
      out.source.push(source)
      continue
    }
    // Turned so that `a` is the one that differs from the other two; the order around the triangle stays.
    const first = inside.indexOf(many === 1)
    const [a, b, c] = [corners[first]!, corners[(first + 1) % 3]!, corners[(first + 2) % 3]!]
    if (many === 1) {
      out.index.push(keep(a), cut(a, b), cut(a, c))
      out.source.push(source)
    } else {
      const ab = cut(b, a)
      const ac = cut(c, a)
      out.index.push(ab, keep(b), keep(c), ab, keep(c), ac)
      out.source.push(source, source)
    }
  }
  return out
}
