// What a person on the page can take: how it looks, how a hand holds it, and what it stands on.
import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  TorusGeometry,
  Vector2,
} from 'three'
import type { Vec3 } from '../src/index.js'

/** How `take` is told about a thing (docs/internals.md, "Things in a hand"). */
interface Held {
  by: Vec3
  thick: number
  carry?: 'hanging'
}

export interface Kind {
  held: Held
  make: () => Group
}

const ZERO: Vec3 = [0, 0, 0]
const material = (color: number) => new MeshStandardMaterial({ color, roughness: 0.55 })

function group(...parts: [geometry: BufferGeometry, color: number, at?: Vec3, turn?: Vec3][]): Group {
  const all = new Group()
  for (const [geometry, color, at = ZERO, turn = ZERO] of parts) {
    const mesh = new Mesh(geometry, material(color))
    mesh.position.set(...at)
    mesh.rotation.set(...turn)
    mesh.castShadow = mesh.receiveShadow = true
    all.add(mesh)
  }
  return all
}

/** An open cup, standing on its zero point. */
function cup(across: number, high: number): BufferGeometry {
  const [r, wall] = [across / 2, 0.003]
  const outline = [
    [0, 0],
    [r, 0],
    [r, high],
    [r - wall, high],
    [r - wall, wall],
    [0, wall],
  ] as const
  return new LatheGeometry(
    outline.map(([x, y]) => new Vector2(x, y)),
    40,
  )
}

const round = (across: number, high: number, color: number): Kind => ({
  held: { by: [0, high / 2, 0], thick: across },
  make: () => group([cup(across, high), color]),
})

const RED = 0xc8553d
const BLUE = 0x5b7f95
const LEATHER = 0x7a5236

export const KINDS: Record<string, Kind> = {
  'a cup, 7 cm': round(0.07, 0.1, RED),
  'a glass, 5 cm': round(0.05, 0.13, BLUE),
  'a jar, 9 cm': round(0.09, 0.13, RED),
  'a rod, 2 cm': {
    held: { by: [0, 0.12, 0], thick: 0.02 },
    make: () => group([new CylinderGeometry(0.01, 0.01, 0.24, 24), LEATHER, [0, 0.12, 0]]),
  },
  'a mug by its handle': {
    // The handle is on the side of whoever takes it.
    held: { by: [0, 0.055, -0.07], thick: 0.014 },
    make: () =>
      group(
        [cup(0.085, 0.11), BLUE],
        [new TorusGeometry(0.03, 0.007, 12, 32), BLUE, [0, 0.055, -0.04], [0, Math.PI / 2, 0]],
      ),
  },
  'a bag': {
    held: { by: [0, 0.38, 0], thick: 0.02, carry: 'hanging' },
    make: () =>
      group(
        [new BoxGeometry(0.1, 0.27, 0.34), LEATHER, [0, 0.135, 0]],
        [new CylinderGeometry(0.01, 0.01, 0.15, 16), LEATHER, [0, 0.38, 0], [Math.PI / 2, 0, 0]],
        [new CylinderGeometry(0.008, 0.008, 0.12, 12), LEATHER, [0, 0.32, 0.07]],
        [new CylinderGeometry(0.008, 0.008, 0.12, 12), LEATHER, [0, 0.32, -0.07]],
      ),
  },
}

const WOOD = 0xb99b78
/** A board on legs; a shelf has them behind only, so that one sees the hand. */
const board = (high: number, wide: number, deep: number, legsAt: readonly number[] = [-1, 1]): Group => {
  const legs = [-1, 1].flatMap((x) =>
    legsAt.map((z): [BufferGeometry, number, Vec3] => [
      new BoxGeometry(0.04, high - 0.03, 0.04),
      WOOD,
      [x * (wide / 2 - 0.04), (high - 0.03) / 2, z * (deep / 2 - 0.04)],
    ]),
  )
  return group([new BoxGeometry(wide, 0.03, deep), WOOD, [0, high - 0.015, 0]], ...legs)
}

/** What it stands on, for somebody so many metres tall. */
export interface Place {
  high: (tall: number) => number
  /** Metres before them, as a share of their height. */
  ahead: number
  make?: (high: number) => Group
}

export const PLACES: Record<string, Place> = {
  'a table': { high: () => 0.75, ahead: 0.25, make: (high) => board(high, 1, 0.5) },
  'a low table': { high: () => 0.45, ahead: 0.25, make: (high) => board(high, 0.9, 0.5) },
  // So far away that what they carry before them is clear of the board.
  'a shelf': { high: (tall) => 0.8 * tall, ahead: 0.34, make: (high) => board(high, 0.9, 0.26, [1]) },
  'the floor': { high: () => 0, ahead: 0.18 },
}

/** Frees what a group holds on the graphics card. */
export function dispose(all: Group): void {
  all.traverse((one) => {
    if (!(one instanceof Mesh)) return
    one.geometry.dispose()
    ;(one.material as MeshStandardMaterial).dispose()
  })
}
