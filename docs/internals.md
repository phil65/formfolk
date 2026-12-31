# Internals: the body, and how a module adds to it

For whoever works on clothes, hair or acting. The design is in `design.md` (§4 the rig, §8 the solver, §10 three.js);
this page says what the code does and which names to build on.

## From a text to a figure

```
Person ── solvePerson (src/model/solve.ts) ──► amounts of the model's 103 modes
       ── shapeOf, styled, stood (src/figure/build.ts) ──► vertices and joints in the A-pose, soles at y = 0
       ── growBody ──► the four bare parts (skin, eyes, teeth, tongue) and BodyFacts
       ── MAKERS (clothes, hair) ──► more parts, hidden skin, soles
       ── buildFigure ──► Figure
```

With `look: puppet` in the text `buildFigure` takes another way: `buildPuppet` (`src/puppet/look.ts`), without a model,
solver or makers. `needsModel(person)` says which way somebody goes, before 2.5 MB of body file are loaded. The rest of this
page is about the natural body where it says "body", and about both where it says "figure"; `figure.model` tells them apart
(`model.id`, or `PUPPET`).

- **Body**: `solveBody` takes the most likely body that has the given measures (`p = q + Jᵀ(J Jᵀ + S)⁻¹ …`, design §8).
  A given measure is met to 0.1 mm, a seed moves the start `q` by 0.6 deviations. Girths are the hull of a cut
  through the skin at a fixed place of the template, lengths are sums over joints.
- **Build**: `woman` and `man` are places among the model's people, and `q` starts there (`FLESH` and `FRAMES` in
  `solve.ts`). GNM has no labels for the sexes; which modes tell them apart was seen in pictures of each mode:
  `body_01` (flat chest and narrow hips to breasts and a wide pelvis), `body_04` (straight trunk to waist over hips),
  `body_05` (firmer limbs), with `body_00` (lean to heavy) taking off the weight that `body_01` brings. The frame
  (height, shoulders, arm, inseam) comes from survey ratios as wishes that only the bone modes answer. A measure moves
  a woman from where the most likely woman stands, so a tall one has the legs of her height, and the judge counts its
  deviations from there (`BodySolution.place`). Girths cannot tell the builds apart (a man's chest minus underbust is
  the larger one); `test/model.test.ts` has a measure of the bust that does.
- **Face**: `solveFace`, one linear step. Each field is a sum of landmark coordinates, scaled so that 1 is one
  deviation among the model's faces. Build faces have stronger implicit leans in the jaw, nose, brows and width.
  `style.plain` scales the result towards the average face.
- **Style**: space warps on the grown body (`styled`): the head about its joint, hands about the wrists, feet about
  the ankles, eyes as a band around both eyes plus each eye alone (at most 1.25). GNM's own `skel_*` modes are not
  used for this: they only lengthen bones. `BodyFacts.scale` says how much larger each skin vertex became, and the
  face shapes are scaled with it, so lids still close on large eyes.
- **Measures** stay those of the body: `style` and soles do not change `figure.measures.height`, only `eyeHeight`.
  `seat` is optional: from the hip joints down to what one sits on, thighs level. A puppet has it; without it an actor
  takes 0.085 m for a leg of 0.8 m, a grown person's thigh.

## Adding parts: a maker

A maker is a function `(facts: BodyFacts, person: Person, made?: readonly Part[]) => Made` in its own folder
(`src/wear/`, `src/hair/`), listed in `MAKERS` in `src/figure/build.ts` in the order the parts are drawn. `made` are the
parts of the makers before it. The package has `sideEffects: false`, so there
is no registry that fills itself: add the import and the name to that array.

```ts
import { LIMBS } from '../model/names.js'
import { type Made, partOn } from '../figure/index.js'

export const scarf: Maker = (facts, person) => {
  // … positions and triangles of your own, in the A-pose, metres, feet at y = 0
  const part = partOn(facts, { name: 'scarf', material: { kind: 'cloth', roughness: 0.8 }, positions, index, color: [200, 60, 50] })
  return { parts: [part], hidden, lift: 0 }
}
```

`Made`:

- `parts`: each a `Part` (`src/figure/types.ts`). `partOn` makes one that moves with the skin: every vertex takes the
  four joints and weights of a skin vertex (`follows`, or the nearest) and what the face shapes do to it, so a beard
  follows the jaw. Normals come from the triangles. For weights of your own fill `joints` (into `skeleton.skinning`:
  the body's 88, then the joints of free cloth, see "Clothes") and `weights` (sum 255) yourself.
- `hidden`: one byte for each skin triangle in the order of `facts.index`, 1 where the part covers it. `buildFigure`
  leaves those triangles out of the skin, so no skin shows through cloth in a deep bend.
- `lift`: metres the person stands higher (soles). Everything is moved up at the end; makers work with bare feet at 0.

`BodyFacts` (all arrays are of the skin and in its vertex order):

| Field | What |
| --- | --- |
| `positions`, `normals`, `index` | the bare skin in the A-pose |
| `joints`, `weights` | four skinning joints a vertex and their weights |
| `limb` | index into `LIMBS`: torso, neck, head, arm_left, arm_right, hand_left, …, foot_right (left is the person's own, +x) |
| `along` | 0 to 1 down the limb. Torso: base of the neck to the crotch. Arm: shoulder 0, elbow 0.5, wrist 1. Leg: hip joint 0, knee 0.5, ankle 1 |
| `around` | 0 to 1 around the limb: 0 front, 0.25 the person's left, 0.5 back |
| `groups` | 1 per vertex of a region: `scalp`, `ears`, `upper_lip`, `chin_region`, `left_cheek_region`, … (`GROUPS`) |
| `landmarks` | points on the skin: `crown`, `hairline`, `occiput`, `ear_left_top`, `chin_front`, `f0`…`f67` (the 68 of the face) |
| `moving`, `shapes` | the first `moving` vertices are those a face shape moves; `shapes` are their deltas in metres |
| `skeleton`, `measures` | joints at rest, and the measures as the body came out |
| `scale` | how much larger than natural the style made the body at each vertex: use it for thicknesses on the head |

A sleeve to the elbow is `limb === arm_left && along < 0.5`; a hem at mid-thigh is a leg's `along === 0.25`; for the
head and its hairline see "Hair" below (`groups.scalp` is too coarse for it). `nearestSkin(facts, points, among?)` finds the skin vertex for points
of your own.

Rules for a `Part`: at most 65,535 vertices (face shapes index them with 16 bits); the vertices that face shapes
move come first and `moving` counts them; `colors` are sRGB bytes; `index` is 32 bit. Nothing in a part may come from
`Math.random` or the clock: the same text gives the same figure.

`test/makers.test.ts` has a collar and a beard made this way.

## Clothes

`src/wear` is the maker of clothes (`wear` in `MAKERS`). A kind of garment is a function from its fields to pieces,
plain data in the coordinates of the limbs (`piecesOf(garment, facts)`); one builder turns pieces into meshes. The
same pieces fit every body, because they name places on it, never positions.

```ts
import { layersOf, piecesOf } from 'formfolk'

piecesOf({ kind: 'trousers', length: 0.6 }, facts)
// [{ type: 'cut', from: [{ limb: 'torso', level: [0.6, 9] }, { limb: 'leg', along: [0, 0.586] }], out: 0.0052, … }, …]
```

There are three pieces (`src/wear/piece.ts`):

| Piece | What the builder does with it |
| --- | --- |
| `cut` | The skin inside its regions, cut at the exact value of every bound, pushed out and smoothed. |
| `sole` | The underside of a foot pressed flat, with a wall around it. The person stands `height` higher. |
| `solid` | A small disc or box on a point of a limb: a button. |

**A cut.** Each bound of a `Region` (`along` a limb, `level` by height on the torso's scale, `around`, `height` over
the sole) is a number on every skin vertex. The skin's triangles are clipped where that number is 0, so a hem is a
line at one value and not the nearest row of vertices. A cloth vertex is a mix of up to three skin vertices and has
their weights and their face shapes. It lies `out` metres over the skin along a smoothed normal, more where an `ease`
says so. Smoothing moves a vertex outwards only, and by 6 cm at most: cloth spans the hollow of the back and never
goes into the body. Edges are turned in by `rim`, so cloth has a thickness to look at. The parts are double-sided.

**Tops hang** (`src/wear/fall.ts`). A piece with `falls` is not cut from the body but from what falling cloth makes of
it (`fallingBody`), the same skin vertices in other places. The trunk is sliced every 1.5 cm; the hull of each slice,
as distances in 64 directions from an upright line, is how far cloth is out there; and from the top down no slice is
nearer than the one above it less 12 cm a metre in front and behind, 40 at the sides. Every vertex of the trunk goes
out to that surface and slides on it towards the middle of its neighbours, so the underside of a bust is spread
instead of folded. It fades out towards the shoulders and the arms; beside the hips vertices slide only where the
cloth is far from the skin, because one that came up from the thigh would go with the thigh in a squat. Levels,
`along` and `around` go with the vertices: a hem stays level and a row of buttons straight. `share` is how much of all
this a garment does (`fit` 0.3 and more: all of it), and `until` the level at which a tucked shirt is back at the body.
Skin between the legs stays where it is, because its way out goes through a thigh, and the skin around it goes out less
and less towards it. A garment falls at least as much as the ones under it, each down to its own `until` (`mixOf`): a
tight sweater over a tucked shirt hangs with the shirt down to the waist and follows the body below.

**The neck.** A `Neckline` is a round hole (a ball about a point in the neck, `wide` and `forward` in neck radii), a
line between `back` and `front` above which there is nothing, and a notch `v` down the chest. `band` keeps only what
is near the hole and the notch: that is a collar or a lapel.

**Free cloth.** Above the hips a top is cut from the skin. Below (`HIPS`, 0.86 on the torso's scale) cloth with a `hang`
goes on as rings: each ring is the outline of trunk and legs with what they wear at its height, never narrower than
the ring above. A ring follows the joints of the hem, and within 10 cm below it the joints of free cloth. A skirt is
a short cut at the waist and rings down to its hem.

**The joints of free cloth** (`src/wear/drape.ts`, `Drape` in `src/figure/types.ts`). Cloth that follows the nearer
leg tears in a stride: one half goes forward, the other back. So free cloth has skinning joints of its own, which the
first garment that hangs adds to the end of `facts.skeleton.skinning` (20 of them: 6 upper skirt, 6 lower skirt, 4
upper tail and 4 lower tail; a figure in trousers has none).
They are ordinary skinning joints: parts name them in `joints`, `posed` and three.js treat them as any other, and
they hold plain data. Each stands for a direction around the hips (front left, left, back left, and the same on the
right), once above the knees and once below, and a pose turns it as **the line that is furthest out in its
direction**, measured along the floor:

- above the knees the lines are the thighs, below them the shins: in front, a skirt lies over the leg in front; behind,
  over the leg behind; between them it hangs. Lines that are about as far out (4 cm) share the joint, so nothing
  jumps when the legs pass each other. A joint below the knees hangs on the one above it.
- behind, a bent leg is hollow: there the line from hip to ankle counts too, once the heel is clearly (12 cm) further
  back than the knees. The cloth spans from the seat to the heel, and it is as much shorter along that line as the
  line is, so the hem of a long skirt stays at the heels in a squat instead of going through the floor.
- `Cut.tail` (tops have it): the joints at the sides and behind never lean forward (`Drape.never`), so a jacket's
  tail hangs behind somebody who sits, while its front lies on the thighs. A skirt goes with the thighs: one sits on it.

A vertex takes the joint of its own side in front or behind (between the legs it mixes both sides), the side's joint
in a narrow band beside the hip, the upper or the lower ones by its height, and the hips above the legs
(`drapedAt`). All of it is a function of the pose alone: no frame knows of the one before.

**Edges.** A cut goes through the skin's triangles one by one, so its edge comes out slightly jagged: each vertex of
a border is drawn towards the middle of its two neighbours there, five times (`straighten` in `cut.ts`). Closed free
hems smooth their reach around each ring. A full trouser cuff has a short downward edge over the shoe opening.

**One over another.** `layersOf(wear)` is the order of building: shoes first (trousers hang over shoes and boots),
then the list's order, but a sweater or jacket listed before trousers or a skirt goes over them, and a shirt listed
before them is tucked in. The builder keeps where the clothes so far lie over each skin vertex; the next cut lies
3 mm over that, measured along its own normal. Clothes that fall differently are cut from different bodies, with the
same vertex in different places; there the builder takes the furthest cloth in front of the vertex (`underOf` in
`src/wear/wear.ts`), but never more than that cloth lies over its own body. So nothing has a layer number, and a jacket
over a sweater is wider than one over a shirt.

**What is hidden.** A cut with `covers` hides the skin triangles that lie a ring of vertices inside its border, and
the same triangles of the garments under it. Skirts, the free part of tops, the front of an open jacket and sandals
hide nothing. A closed shoe hides the foot down to the floor.

To add a kind: a function to `Piece[]` beside `topPieces`, `bottomPieces` and `shoePieces`, and its fields in
`src/person`. `test/wear.test.ts` holds what must stay true; the sheets `docs/pictures/wear-*.png` show it.

Not there yet: trousers tucked into boots, heels, pockets and seams, and cloth that swings or falls by its weight.
Free cloth is the tent over both legs: a wide stride opens a skirt as far as the legs go, however narrow it is cut;
where both halves of a skirt meet behind there can be a crease; and the cloth knows of no chair, so what hangs down
behind a seat goes through it.

## Hair

`src/hair/` makes three parts: `hair`, `brows` and `lashes`, each a maker in `MAKERS`. A bald person has no `hair` part.

**The head** (`headOf(facts)`, measured once a body, about 30 ms). Directions from the middle between the ears are two
angles in degrees: `az` around (0 the face, 90 the person's left, 180 the back) and `el` up (90 the crown).

| What | Is |
| --- | --- |
| `skull(az, el)` | metres to the skin that way: a line cast at the triangles of head and neck, ears left out unless asked for |
| `hairline(az)` | the `el` where hair ends: forehead, temple, sideburn, the notch around the ear, then a height that falls to the nape. Never below -60: lower lines run along the neck |
| `wall(az, y)` | how far head, neck and trunk reach at a height, from the upright line through the head: what hanging hair lies on, down to under the hips and under the longest hair; arms are no wall |
| `worn(az, y)` | the same with the clothes over it, once `dressed(facts, head, parts)` has given them to the head. Without clothes it is `wall` |
| `levels`, `ears`, `size` | heights (crown, brow, ears, chin, neck, chest), where the ears are, and how much larger than natural the head is |

All sizes in a style are multiples of `size`, so a head of 1.5 has the same hair, larger.

**A style** is a function `(head, given) => Hairdo`; `given` is `length`, `volume`, `part`, the colour and the words for
the dice. `STYLES` has the eight that grow hair. A `Hairdo` is data:

- `lift(az, down)`: how far the closed layer stands over the skull. That layer (`cap.ts`) is one surface from the crown
  to the hairline, in the hair's colour: whatever the locks do, no scalp shows. `fade` blends its last rows into the
  skin (stubble), `scalp` lets skin colour through (`buzz`), `hollow` darkens it between curls.
- `locks`: each a `Lock`, a middle line with, at every point, the way outward, a width and a thickness. `sweep` makes
  a lock a ridge of three points across: the edges sink under the neighbours and are darker, so strands show without a
  lamp, in smooth and in flat shading.
- `balls`: a bun, the tie of a ponytail.

Three ways to lay locks, in `styles.ts` and `flow.ts`:

- `tiles`: short locks from roots all over the scalp (`rootsOf`), running away from a whorl or a parting like the
  tiles of a roof, or towards a knot (`inwards`). `crop`, `side`, `bun`, `ponytail`.
- `curtain`: long locks from a parting down the sides and the back. They leave the head below the ears and hang
  (`hang` in `fall.ts`): straight down, and where `wall` is in the way they lie on it, with a limit on how fast they
  go out and come back in, so nothing kinks over an ear or a shoulder. `bob` ends over the shoulders; `long` sends
  all hair behind them, before it is out as far as they are, and spreads it over the back below. Nothing is pushed out
  of the body point by point: every lock comes to rest the same way.
- the tail of a ponytail: one hung line, eight strands wound around it.
- `curls`: overlapping curved ridges on the closed cap, instead of individual balls.

`long` and the tail of a `ponytail` lie on the clothes (`worn`): `buildFigure` hands every maker the parts made before
it. A `bob` ends over the shoulders and asks the bare body: a shirt there would only spread its tips.

Hair has no face shapes (`moving` is 0). Its weights go by height: the head down to the jaw, then the neck, then
`spine_3` below the shoulders. A style that says `rests` (`long`) goes by what it lies on instead (`byRest` in
`mesh.ts`): from the top of the shoulders down it has the weights of the trunk's skin behind it, taken on a grid
around the body and mixed between its places, so neighbouring locks stay together; an arm counts as its shoulder, a
leg as the hips. From there up to the top of the ears it goes over to the neck and the head, above the jaw only as far
as it hangs off the skull: the closed layer and the locks on it stay with the head. So a turned head winds the hair, a
shoulder stays under it, and the ends follow the hips. It does not swing.

**Brows and lashes** (`face.ts`) are parts that move with the face: every vertex follows a skin vertex with its face
shapes (`partOn`). A brow is one lock through the landmarks `f17`…`f21` and `f22`…`f26`, so `face.brows.height` and
every mood move it; `thick` is its width. Lashes stand on the upper lid's own edge, the skin vertices that border
`eye_sockets`, so they close with the lid.

**Colours of skin and eyes** are in `src/figure/colors.ts` (`colorsOf`): blush on cheeks, ears, nose and hands (less red
on dark skin), darker skin around the eyes, lips, and for the eye a white that reddens to the corners, an iris with a
dark rim, a pupil, the lid's shade and a painted light in the eye.

Triangles (average woman, usual length): `buzz` 3,200, `crop` 9,100, `side` 10,600, `bob` 6,400, `long` 9,700, `bun`
10,800, `ponytail` 11,200, `curls` 8,500; brows 120, lashes 168. A style builds in 10 to 50 ms.

Hair uses `Math.sin` and its kin, which engines need not round alike: the same text gives the same bytes in one
engine (the tests hold that for Bun), not promised across engines.

To add a style: write a `Styler` in `styles.ts`, add it to `STYLES` and to `Hair['style']` in `src/person/types.ts`
(then `bun scripts/format.ts`), draw it (`docs/pictures/README.md` has the commands), and `test/hair.test.ts` builds
it on every example.

## Poses

`Pose` is the place of the hips, 64 quaternions (each joint against its parent, in model axes, relative to the A-pose)
and 68 amounts of face shapes. `placed(skeleton, pose)` works out design §4:

```
W_j   = W_parent · R_j                       pos_j = pos_parent + W_parent · (rest_j − rest_parent)
D_d   = W_c · rot(axis_c, s · twist)         for skinning joint d that follows control joint c
vertex = Σ w_d · (D_d · (v − rest_c) + pos_c)
```

A joint of free cloth (`drape` in its entry) has a place of its own to turn about instead of `rest_c`, carried by the
hips or by the joint it hangs on, and `D_d` is the hips' turn times the swing of its line (`placed` gives the places
as `spots`, `pivotOf` the place in the A-pose).

`twist` is how far the driver's quaternion turns about the bone of `c`; `s` is `fraction − 1` if the driver is `c`
itself, else `fraction`. That is GNM's rig: `test/figure.test.ts` compares 400 vertices of six people in random poses
with GNM's own numpy code (`data/posed.json`): 0.2 mm on average, 3 mm at most (what four joints a vertex and
weights in 255ths cost).

`turn`, `aim` and `bend` set joints, `grounded` puts the lower foot back on the floor, `POSES` are the poses to look at
a figure in (`stand`, `arms-up`, `squat`, `sit`, `stride`, `twist`), `MOODS` and `express` are faces as shape amounts.
`posed(figure, part, pose)` gives the vertices on the CPU, `jointsOf` the joints. Acting builds on `Pose`, `turn`,
`aim`, `jointsOf` and the names in `JOINTS` and `SHAPES`.

## Acting

`formfolk/act` (`src/act/`) turns orders with times into a `Pose` at any second. There are no motion clips: every
motion is worked out by code from the person's own bones, so legs of any length walk with steps of their own.

```ts
import { createActor, tell } from 'formfolk/act'

const anna = createActor(figure) // at the origin, facing +z; options: at, facing, ground, seed, idle, manner
const there = anna.go({ at: 1, to: [0, 0, 4] }) // answers the second she is there
anna.look([2, 1.6, 4], { at: there })
anna.feel('happy', 0.8, { at: there })
thing.applyPose(anna.poseAt(seconds)) // any second, in any order
anna.placeAt(seconds) // { at: [x, y, z], facing: degrees }

tell(anna, { gesture: 'wave' }, seconds) // the same as data: { text: 'Anna does "wave" from 4.7 s until 7.1 s.', ends: 7.1 }
```

An actor is nothing but its orders: `poseAt` is a pure function of them and the second, with no clock and no state
between calls. Chance (blinks, glances, shifts of weight) comes from `chance(seed, …)`, so the same orders give the
same pose at the same second, and orders may still be added after poses were asked. One `poseAt` takes 0.1 to 0.5
milliseconds.

**Orders.** As methods on the actor, or as data through `tell(actor, order, now)`, which answers in a sentence what
they will do and when it ends; a wrong name or field throws with what to write instead. `ordersGuide()` is the list
for an agent's prompt.

| Order | Does |
| --- | --- |
| `go` | walks to a place, also `via` places on a curve, with a `gait` (`stroll`, `walk`, `hurry`, `jog`, `run`, `sprint`), `speed` or `seconds`, `gap` and what to face there; turns on the spot first if the way starts more than 60° off, but steps back or aside to a place up to 0.5 m away; `turn: false` steps there however far, `turn: true` turns also for a short way |
| `turn` | turns on the spot in steps, to degrees or to a place |
| `look` | at a place, at a direction, or at where something is at a second (a function); `null` lets go |
| `sit`, `stand` | sits down on a seat behind them (`height`) or `on` one they stand before, the legs hanging when it is too high for them; gets up |
| `feel`, `calm` | feelings from `FEELINGS` with a value, several at once; each is a face and a posture |
| `face` | one of the 68 shapes by hand, over everything else |
| `gesture` | `wave`, `nod`, `no`, `shrug`, `clap`, `stop` from `GESTURES`, or one of one's own as data (below) |
| `point`, `reach` | a straight arm at a place; a hand to a place as far as the arm goes (the hand on that side) |
| `take`, `put` | takes a thing of the host's by its name `from` where it stands, carries it `upright` or `hanging`, puts it down at `to`; without `from` it is in the hand from then on |
| `pose` | one of `POSES` by name, blended in and out |
| `say` | the mouth moves a syllable at a time for a text; no sound |

**Checking.** `checkMotion(anna, { from: 0, until: 12 })` looks at an actor sixty times a second and answers
`{ ok, findings, measured }`, for a host to hand to the agent that wrote the orders. A finding has `kind` (`slide`,
`ground`, `jump`, `reach`, `inside`, `clash`, `wrist`), `part` (`left foot`), `from` and `until`, `amount` with its `unit`
(`cm`, `s`, `°`), and a `message` that says what to do. It measures the pose (`moments.ts`) and reads the orders (`clashes.ts`), so it wants the
actor itself, not a copy. Ways, turns, seats and gestures of its own are silent on the example people; a named pose is not when it is blended in or lies over a walk, as its feet do slide then. Head and trunk are simple forms as large as
their vertices (`forms.ts`): only a hand 3 cm deep in the head or 6 cm in the trunk counts. A foot that swings, and one
across the edge of a stair, is left out: steps know nothing of edges, and nobody who writes orders can change that.

A `wrist` (`wrists.ts`) is a hand bent more than 70° back or towards the palm, more than 30° towards the thumb or the
little finger, or turned more than 90° about its forearm. The first two are the limits of Booca All Sports, measured
apart, with the hand as it was grown as zero. For the turn zero is a hand held out to be shaken: there the palm faces along
the axis of the elbow, a forearm goes about as far to either side, and its whole way is 180°. So it is counted from the
elbow as it is bent, and not from the A-pose, whose palm is 17° outward of that. It has to be: an arm here gets to a
place by the shortest turns and never turns the upper arm about itself, so the hand's turn under the forearm alone can be far off
(thumb down with the elbow out is 156° by that, and 92° in truth). An elbow bent less than 30° says nothing
of the turn, as the whole arm can turn then. Three degrees over a limit are nothing, and neither is a peak of up to 10°
that is over within a quarter of a second. A hand that nothing turns is left out. Taking and putting
a thing is silent at usual places ("How the hand comes to it" below). What is left: a cup from high over the head, and what is
carried `hanging` from a place where its handle is about as high as the hips or higher.

**Two passes.** The first (`legs.ts`, `steps.ts`, `way.ts`) knows only ways, turns and seats: where the person is,
where they face, and every footprint with four times (heel off, toes off, heel lands, flat). `placeAt` and `headAt`
answer from it alone, so one actor can look at another without a loop. The second (`body.ts`) makes the pose for a
second, in this order:

1. the feet, from the footprints: a planted foot does not move and lies on the ground as it slopes there (level over
   the edge of a stair). A heel comes up slowly at first and fastest when the toes leave, about the joint of the toes,
   whose tip leaves last; the foot swings on at the speed that gives the ankle, lands on the heel, and the sole falls
   and settles;
2. the hips (`hips.ts`): between the feet, with the fall and rise of a step (a walk is highest over the standing foot,
   a run lowest), and as low as both legs need. What a foot needs that lands or leaves is spread over a tenth of a
   second around it, so the hips never jerk;
3. spine and shoulders (what the arms do to them comes by itself, below): lean of the gait, against what makes them faster or slower and uphill, counter-turn against the
   hips, the manner's carriage, breath;
4. the arms swing against the legs, by how far apart the feet are, so they stop when the feet do;
5. the legs by two-bone IK from hips to ankles;
6. hands on the thighs, or beside the hips when the arms are far too short, from early on when they sit down (the hips
   are on the seat before the back is up again: it has
   all of `DOWN` and `UP` in `legs.ts` to bow and straighten), then gestures, reaching and pointing;
   An arm that carries something is held before the gestures, so a gesture with that hand moves the thing;
7. the head: held steady in the world and turned to what they look at, the neck taking half; then the eyes;
8. a named pose blended over all of it, then the hands on their way to a thing, and the fingers of those that have one;
9. the face: feelings, lids that follow the eyes, speech, blinks, shapes set by hand.

**Shoulders go along with the arms** (`Body` in `rig.ts`, `shoulders.ts`): up and back as an upper arm is raised, however it is
moved. That is one rule in one place. Whatever sets a joint in the second pass turns a shoulder by manner, breath, feeling or a
`shrug` and an arm by what it was told, as if the shoulder stayed. `Body` adds the turn that the arm's direction in the chest
gives: it moves where the arm starts (`place`, `startOf`) and is in the turns only at the end (`shown`). So bones point where
they were told to, and only their start moves, by up to 4 cm. What puts a hand somewhere (`armTo`, `armAt`, `placeHand`) works the
arm out again until its start stays, three times as a rule; meanwhile the elbow keeps its side, or a hand straight away from
where the elbow points would make it change sides for ever. `Made.turns` of a gesture are without that turn as well. `POSES`
as poses of a figure are as they were; as an order they have it like everything else.

The numbers are from Ludewig et al. 2009 (J Bone Joint Surg Am 91:378, pins in the bones of 12 healthy people), the hanging arm from
their table I, the rest read off figures 5-A and 5-C at 200 dots an inch, to about 0.3° (their standard errors are 2 to 3°):

| Upper arm from hanging | 0° | 20° | 40° | 60° | 80° | 100° | 120° |
| --- | --- | --- | --- | --- | --- | --- | --- |
| collar bone up, arm forward | 5.9 | 9.8 | 10.5 | 11.9 | 12.9 | 13.9 | 14.4 |
| collar bone up, arm aside | 5.9 | 13 | 15.1 | 16.7 | 17.6 | 19 | 19.4 |
| collar bone back, arm forward | 19.2 | 19.8 | 21.3 | 22.7 | 24 | 25.8 | 31.7 |
| collar bone back, arm aside | 19.2 | 28.7 | 33.3 | 37.1 | 39.5 | 41.8 | 43.9 |
| blade turned up, both | 5.4 | 12 | 18.6 | 25.5 | 31.7 | 38 | 45 |

Between forward and aside the share is the cube of the sine of the angle from straight ahead: so their third way, 50° from there, lies
at 0.45 as in the figure (0.36 to 0.52). Behind
the back counts as aside, across the chest as forward: nobody measured those. From 120° on the last value holds, and the
difference between the two ways fades, as straight up is neither. Our `left_shoulder` is one joint for collar bone and blade, and the
joint of the arm hangs 3.7 cm under the end of the collar bone, on the blade: as the blade turns up, it swings out and up. `shoulderBy`
works out where that brings it, with a collar bone of 15 cm. By the collar bone alone an arm straight up would lift the
shoulder by 1.4° over the A-pose, with the blade by 5.2°. The A-pose is zero: there the arm is raised by 44° already, so a
hanging arm lets the shoulder down by 8° (2.3 cm) and lets it come 9° forward, one to the side lifts it by 5°, one straight ahead brings it 11° forward.
The collar bone's turn about itself (31°) is left out, as nothing of the skin shows it. Puppets and figures drawn by programs have it too.

**Sitting** (`hips.ts`): the hip joints come to `seat` over the seat. Would a leg have to be longer than it is to stand on the
floor then, its foot leaves the floor with the weight and goes to where the shin hangs straight down from a level thigh;
from a tenth of a leg on that is missing it hangs all the way, below that a part of it. Without room under it the foot stands
there. On the way it keeps to the hips and not to the floor, so no leg gets too long. On a seat higher than their hips they
rise first and then go back, so they do not pass through its edge, and `headBy` with them; getting up is the same backwards.
Whose feet both reach takes none of these ways. A hand rests beside the hips when an upright person's arm is a sixteenth
short of the place on the thigh, from an eighth on all the way.

**Looking** has limits and an order: the eyes go first (28° around, 18° up, 24° down), the head follows for what
they cannot reach, the chest for what is far to the side or behind. Each layer has its own time (eyes 0.13 s, head
0.55 s, chest 0.9 s).

**Gaits and manners** are tables (`GAITS`, `MANNERS` in `gaits.ts`). A gait sets speed, the four times of a step,
how the foot leaves and lands, lean, how the arms are held and swing, and how straight a leg gets. A gait whose toes
leave before the other heel lands is a run (`flies`: jog, run, sprint): longer steps are longer flights then, as a leg can
only carry so far. A runner leans into a bend (`bankOf` in `hips.ts`) and, unless a speed or seconds were asked for, is as
slow on the way as its tightest bend needs (`bendOf`, `GRIP`). Told to be slower than a brisk walk (`SLOWEST_RUN`), a runner
walks. The person's `manner` (`calm`, `lively`, `tired`, `proud`) scales step length, swing, carriage, breath, blinks and
restlessness, in standing as in walking. The usual speed follows the legs (`1.25 · √(inseam / 0.8)` m/s), and a way is
cut into a whole number of steps that end with the feet together.

**Starts, stops and hills** (`way.ts`, `steps.ts`): a `Pace` brings the speed up and down again without a kick, over
one or two steps of a walk and more of a run. The weight goes over to the foot that stays (`LEAD`) before the other
heel comes up. `marksOver` sets the places where feet land, shorter ones where somebody is slower; every time of a step
is a share of the steps around it. A run's slow first and last steps are walked, without a flight; every run has all of its flight from a jog's speed on,
and its steps are as long as the speed of the moment asks for. With `seconds` a way
takes just that long from setting off until they stand there, a turn towards it included (one to `facing` comes after):
`speedFor` looks for the speed, between 0.05 m/s and what the gait can do (about 2 m/s walked, a quarter more than its own speed in a jog, run or sprint), and what no gait
can keep is an error that names the nearest seconds. Uphill and downhill
steps are shorter and, unless a speed was asked for, slower, the hips hang a little lower, and uphill the heel behind
comes up earlier.

**Back and aside** (`planUnturned` in `unturned.ts`): one way for every direction, facing the same all the time. Its
part to the back is gone in steps that pass each other, its part to a side in pairs: the foot on that side steps out,
the other one to it, 30 cm at a time, so shoes never cross. A step back is one ahead read from its end (`Swing.back`):
the toes come down first, the heel is lowered, and in front the heel leaves last. Steps back are 0.42 m at 0.72 m/s
for a leg of 0.8 m (a walk: 0.7 m at 1.25), steps aside 0.34 m/s; the gait and the manner scale both, `speed` up to
1.6 times that. The weight goes over to the foot that stays before the body gets going (`WayMove.leaves`), `early` has
it over the foot that stepped out while the other one follows, and `slant` says how much of the way is ahead of them,
so the trunk leans against what really pushes. `Legs.go` decides who steps: near (`NEAR`), without `via`, not at a
run, and not when `facing` has them look that way there anyway.

**Turns** go in pairs of steps: one foot opens towards where they turn, the other follows, once up to 61 degrees and
twice for any more, the first pair up to 92 degrees. A foot lands at the place nearest to its own that lets a shoe pass
the other (`NEARBY`, `footGap`, `footRoom` in `steps.ts`), and that leaves the next foot room to land at its own, so
that a turn ends with the feet where they always stand. It is off the floor before it goes round and over its place
before it is down, and the body turns evenly between them. A turn towards a
way (`goesOn`) leaves out its last step: the foot that is behind takes the first one of the way instead. Who looks at
nothing in particular looks where they turn to a third of a second before the body gets there.

`test/motion.test.ts` has what a jog, a run, a sprint, a turn, a walk and sitting down must hold, in numbers, `test/unturned.test.ts` the
same for steps back and aside. To look at it:
`formshot anna.person.yaml --lib <this checkout, built> --view side --order 'go: {to: [0, 0, 8], gait: run}' --clip 0..4
-o run.mp4`.

**Names.** Orders that a host's animals have too are named as they are there, so a film reads the same for a person
and an animal: `gait`, `feel(name, value, span)`, `sit({ at, until })`. `poseAt` and `placeAt`
are named for what they answer; `stand` is its own order.

**Gestures as data.** A gesture is `{ seconds, keys, repeat? }`, and `actor.gesture(gesture, { at })` or the order
`{ gesture: { seconds, keys } }` plays one that an agent wrote; the built-in ones are written the same way
(`src/act/gestures.ts`). A key is a moment at a share of the gesture's time (`at`, 0 to 1); before the first key and
after the last the body comes from and goes back to what it does anyway. In a key:

- `reach: { right: { at, from?, fingers?, palm?, elbow? } }` puts the middle of a hand (the knuckle of its middle
  finger) at a place and bends the arm for it: `at` is metres to their left, up and forward of the joint `from` (the
  chest, `spine_3`, without), as on somebody 1.7 m tall and in proportion on everybody else; from `head` or an eye it
  is in proportion to the head. `fingers` and `palm` are the directions they face, `elbow` where the elbow points. A
  place out of reach is no error: the arm goes as far as it does.
- `aims` and `turns` set single joints (where a bone points; degrees about x, y, z), `head` adds degrees down, to
  their left and tilted, `hands` gives a hand its shape.
- `ease` says how the way to the next key is travelled.

The places are worked out once, when the gesture is made, on the person as they stand upright, and kept as turns of
arm, elbow and hand: so a hand goes with the chest when somebody bows or walks, but it does not follow a head that
turns to look somewhere. `checkGesture(data)` lists what is wrong with one, each with what to write instead;
`makeGesture` and the order throw the same. `hand: 'left'` mirrors a gesture to the other side.

**Hands.** A hand has a shape by its name (`HAND_SHAPES`: open, wide, relaxed, fist, grip, point, peace, thumb-up) or
finger by finger: `{ index: 0, thumb: 1, pinky: { bend: [1, 1, 0], spread: 0.5 } }` closes each joint from 0 to 1 and
leans a finger away from the middle one; a finger left out is straight. The four fingers close on hinges found from the
hand as it was grown, a thumb goes a share of the way to where its bones point when it lies over the folded fingers.
`shapeHand(figure, pose, side, shape)` sets one in a pose, a gesture's key has `hands`, and
`bun scripts/shot.ts … --hand fist --view hand,hand-side` shows one.

**Things in a hand** (`things.ts`, `holding.ts`, `grasp.ts`). formfolk makes none: the host has the object, orders name it, and
`thingAt(name, t)` says where it is at any second: `{ at, turn, hand, since }`. `placeThing(object, name, actors, t)` of
`formfolk/three` puts an `Object3D` there; of several actors the one counts who touched it last, and at first the one who has it first.

```ts
const has = anna.take('cup', { at: 3, from: [-0.2, 0.8, 0.4], by: [0, 0.05, 0] }) // 3.9
const there = anna.go({ at: has, to: [0, 0, 3] })
anna.put('cup', { at: there, to: [-0.2, 0.8, 3.4] }) // the second it stands there
anna.take('bag', { at: 0, hand: 'left', carry: 'hanging' }) // in the hand from the start
stage.add(cup) // beside the people, not under one of them
placeThing(cup, 'cup', [anna, bruno], seconds)
```

- **How a thing sits in a hand:** model it as it stands, y up, with its zero point where it is held, or say with `by` which
  point that is. This point comes to the middle of the closed fingers. Carried `upright` (the usual way, on a bent arm
  before them) the fingers run around the thing's y axis, little finger below, thumb above. Carried `hanging` (at the end of
  the arm) they run around its z axis, with y up along an arm that hangs: the handle of a bag lies along z. Both ways the thing's z
  points where they face and its x to their left, in either hand. A handle for a grown hand is 9 cm long or more
  and 2 to 3 cm thick; `thick` (0.03 without, 0.09 at most) says how thick it is there, and each finger closes until it lies against that.
- **The thumb** (`thumb.ts`): round something thin, a rod or a handle, it lies over the closed fingers. Round something thick it
  goes round the near side, opposite the fingers. `graspOf` asks how deep a thumb over the fingers would be in the thing: from
  the thickness on where it is (3 cm in a hand of somebody 1.68 m tall, 2.7 cm at 1.5 m, 3.2 cm at 1.92 m) it goes over from the one to
  the other within about 1 cm, its tip by 4 to 5 mm for each millimetre. On the way it is up to 8 mm in the thing, as over the fingers.
  - Round the near side each of its three bones points past the thing as a tangent from where it begins (`thumbRound`): the thumb is
    straight until it touches and lies round it from there. `thumbTo` turns the joints for that, and rolls the first two so
    that its flesh faces the thing and the joints close towards it. No shape of a hand in a gesture can say this.
  - A thumb swings 65° before the palm without effort. So something thick lies up to 3 cm farther out in the hand than the 0.83 of
    the way to the knuckles that is usual, as far as all four fingers still get round. Then it swings farther, up to 100°,
    and its ball gives way. That is enough for all that `take` allows (9 cm) in a level hand
    of any grown person. What still does not go (a steep slant) has the thumb rise along the thing, by 45° at most.
  - Where thumb and index finger meet (4 to 5 cm) the thumb lies beside it.
  - Open, as the hand comes and after it lets go, the thumb is on the same side, 20° farther out and nearly straight.
  - A thumb whose root is not on the near side has no such way: on puppets and most figures drawn by programs it begins
    beside the middle of the thing. It stays over the fingers; only in a very small hand (a puppet 1.1 m tall) something thicker than
    about 6.5 cm moves it a little.
- **How it is turned:** a hand comes to an upright thing from where they stand, whatever `facing` it has there, and the thing
  keeps that turn against the hand from then on. So a mug has its handle towards them when they take it: the mug itself on the +z
  side of the handle, and `facing` the way they face. To a `hanging` handle the hand turns along it.
- **How the hand comes to it** (`coming.ts`): so that the wrist can do it, which the order settles once. It tries poses at four seconds
  of the way (two before the hand is there, there, and one after) until the wrist is fine in all of them, and keeps what it found in the `Hold`,
  for taking and for putting apart. An order that is told later and changes how they stand then does not change it.
  - Something `upright` lets the hand come in at a slant about the way the palm faces: the fingers point down as the forearm does, 50° at
    most, and up to what is high. The slant is the least with which the wrist bends about 25° aside: 21° for a cup on a table 0.8 m
    high and 0.4 m ahead of Anna (1.68 m), 39° for one on a low table (0.45 m), none for one at the height of her chest. The
    fingers and the thumb close round the thing as it lies across the hand then, and the thumb points less up along it, by 0.8° for each
    degree of slant, or it would be over the rim of a cup. Fingers that point down go
    lower: so the hand has the thing higher up, by up to 5 cm, and they stay over the table that its zero point stands on.
  - On the way into how it is carried, and from there to the place where it is put, hand and fingers go round the thing and along it
    (`graspBy`). The thing itself does what it would do in a level hand: it stays upright and does not jump.
  - The handle of something `hanging` lies across and has the hand from above. There the elbow goes out and up, about the line from
    shoulder to wrist, in steps of 5° and only until nothing is too far. For what is upright and far aside it does the rest that way
    too, mostly inward.
  - A mug's handle is taken at a slant like a cup. Nothing says that something is a handle (`by` may be zero there), and the elbow is no
    way out for it: a hand that is level is bent aside by just as much as the forearm is steep, and with
    a mug on a table 0.8 m high no elbow gets Anna's wrist below 47°.
- **How it hangs** (`swing.ts`): a `hanging` thing has its y up, not the hand's: a hand that waves or points turns, and the
  bag still hangs down from it. From there it swings as a pendulum on the point the fingers hold. How far is worked out from
  where the hand was in the last 3 s, at fixed seconds (30 a second), by adding up what is left of each push (damping 0.25: it
  hangs still about two seconds after a stop). So any second may be asked for in any order, and the answer is the same to the
  last bit. Nothing after the second asked for counts. The hand's places are kept, some 12 s of them, until anybody is told
  something new (`whileTold`, `whileAsked`): frames near each other share them, and a frame
  on its own needs some 90 more poses, about 10 ms in place of 0.1.
  The pendulum is as long as the thing is from `by` down to its zero point, at least 0.15 m; with the zero point at the handle
  it is 0.35 m, as nobody says how far down the thing goes. Fingers hold a handle, so 0.6 of the swing shows, and it goes
  20° forward and back at most, 12° away from the body and 4° towards the leg. It hangs still when it comes into the hand,
  also in the middle of a walk, and is still again when it is put down. `thingAt` has the swing in it; the pose does not:
  the arm feels nothing of it, and the handle rocks in the fist. What is carried `upright` does not swing.
- **Reaching it:** hips and back bend, and the knees for what is low, only as far as the arm needs. A thing should stand about
  0.4 m before them. Who looks at nothing in particular looks at it.
- **No loop:** a look, a `point` or a `reach` may follow a thing (`(t) => anna.thingAt('cup', t)!.at`), also one in their own hand.
  A thing in a hand needs the whole pose; asked for while any pose is being made, the holder answers with one that leaves out
  every look, point and reach that is a function, so nobody asks further (`poseBy`). What this costs: while the
  holder turns the chest to follow something far to the side, others look a little beside the thing, not at it.
- One hand a thing, one thing a hand. Orders are checked against those told before them: tell them in the order of time.

**Not there yet:** a clip player, eyes that converge on near things.

Stills of motion: `bun scripts/shot.ts '{…}' --order 'go: {to: [0, 0, 4]}' --at 0,0.4,0.8 --view side --across`
shows the orders (YAML, from second 0) at these seconds, with `--thing` what they take and with `--block` a table; `docs/pictures/README.md` has the `act-*.png` sheets. The
test page (`demo/view.ts`) plays an actor on its own clock and keeps every order it gave, so a person who is changed
goes on with what the one before was doing.

### A figure from elsewhere

A figure need not come from `buildFigure`: an actor, the pack and `figureObject` take any `Figure`. `checkFigure(figure)`
(`src/figure/check.ts`) says what is wrong with one, as problems with a path into it:

- **Errors:**
  - Joints: the 64 of `JOINTS` in that order (an actor finds them by name, a stage by their place), `hips` first and
    the only one without a parent, every other after its parent.
  - Skinning joints: each follows a joint that is there; one of free cloth hangs on -1 or one before it and has lines
    with a length between joints that are there.
  - Parts: a known material; three numbers a vertex in `positions`, `normals` and `colors`, four in `joints` and
    `weights`; corners in `index` and skinning joints that exist; four weights that sum to 255; no number that is none;
    face shapes within `SHAPES` that move vertices among the first `moving`.
  - Measures: every one a number of metres, `height` and `eyeHeight` from 0.3 to 3, `inseam` and `thigh` above nothing
    (an actor steps and sits by them); a `manner` there is.
- **A warning,** only when there are no errors: the face shapes an actor moves by itself (`ACTED_SHAPES`, 46 of the 68:
  feelings, speech, looking, blinking) that no part moves with. The figure acts, and shows less; somebody packed with
  `face: false` has this warning on purpose.

`createActor` itself throws for a figure whose joints are not so, with the first of those errors: before, the turn of
a missing joint went to the first one, the hips. It does not run the whole check (2 to 20 ms a figure).

### A look as data

A look is a function from a person and their dice to a figure as plain data, a `Draft` (`src/draft/types.ts`, experimental):
forms, no vertices. `buildDraft(draft, person)` makes the `Figure`: it lays the 64 joints, draws the forms, hangs them on
the joints, makes the face move and works out the measures. `checkDraft(draft)` says before that what is wrong, with the
place in the data and what to write instead; `buildDraft` throws with the same list, and with that of `checkFigure` if a
figure came out broken all the same (a defect of the look or of formfolk; it costs about 1 ms). The puppet is made so
(`src/puppet/look.ts`, `hair.ts`, `sizes.ts`).

```ts
import { buildDraft, diceOf, type Draft, type Person, type PersonDice } from 'formfolk'

function peg(person: Person, dice: PersonDice): Draft {
  const height = person.body?.height ?? 1.6 + 0.05 * dice.body.normal('height')
  const skin = person.skin?.color ?? '#d9a07e'
  const [arm, leg] = [
    ['left_arm', 'left_elbow', 'left_hand'],
    ['left_leg', 'left_knee', 'left_foot'],
  ] as const
  return {
    id: 'peg-1',
    height,
    bones: { hip: 0.4 * height, shoulder: 0.72 * height, shoulderWidth: 0.24 * height, arm: 0.26 * height },
    head: { wide: 0.26 * height, tall: 0.28 * height, deep: 0.24 * height, color: skin },
    face: {
      eyes: { at: [0.35, 0.05], size: [0.14, 0.22] },
      mouth: { y: -0.4, wide: 0.5, lips: 0.02, color: '#3d1219' },
    },
    trunk: { wide: 0.2 * height, color: skin },
    parts: [
      {
        name: 'skin',
        material: 'skin',
        forms: [
          { kind: 'tube', joints: arm, thick: 0.05, round: true, both: true, color: skin },
          { kind: 'tube', joints: leg, thick: 0.07, both: true, color: skin },
          { kind: 'box', at: [0.05 * height, 0.03, 0.04], size: [0.09, 0.06, 0.2], on: 'left_foot', both: true, color: skin },
        ],
      },
      {
        name: 'shirt',
        material: 'cloth',
        forms: [{ kind: 'cloth', from: 0.72 * height, to: 0.34 * height, out: 0.015, color: '#c8553d' }],
      },
    ],
  }
}
const figure = buildDraft(peg(person, diceOf(person, 'peg')), person)
```

**Places** are in metres, barefoot on the floor, x to the person's left, y up, z to the front, every size from edge to
edge. The arms point 45° down in this pose. Soles are drawn below 0 and `sole` says how thick they are: the figure is
lifted by it. In the face x and y go from the middle of the head, 1 is the crown and -1 the chin.

**The parts of a draft:**

- `bones`: heights of hips, top of the trunk and ankles, widths between hip and shoulder joints, lengths of arm, hand and foot.
  What is left out is that of a grown person as tall. `places` moves single joints; the left one of a pair moves the right one too.
- `head`: an egg or a box. It is drawn into the first part and carries the face and the hair.
- `face`: where eyes, brows, nose and mouth are, how large and in which colours. The motion for the shapes of an actor is
  built in. An eye without `white` is a dot, one without `lids` gets flat when it closes. With eyes and a mouth all 46 of
  `ACTED_SHAPES` move something.
  `square` makes eyes, brows and mouth angular; they move for the same shapes. `light` is the small light in a pupil, and
  the only way to one in a dot.
- `trunk`: a bell, as wide at each height as a curve says; `square: 0.4` makes it almost a block. Cloth and flat pieces lie
  on it. Without a `color` it is not drawn and only there for that. A figure may be without one: then it has no `cloth` and
  no `flat` on the trunk, but rings, boxes and lines.
- `parts`: a name, a material and a list of forms.
- `measures`: only those the look knows better. Without a trunk `chest`, `waist` and `hip` are 0.

**Forms:**

| Kind | Fields | For |
| --- | --- | --- |
| `rings` | `rings` (each `at`, `wide`, `deep`, `tip`), `square`, `sides` | a skin over outlines: a shoe, a mitten, a tail |
| `ball` | `at`, `size`, `turn`, `sides` | an egg with three sizes: an ear, a curl, a bun |
| `box` | `at`, `size`, `top`, `turn`, `round`, `steps` | a block with sharp or round edges; `top` is how wide and deep it is above |
| `line` | `points`, `thick`, `straight`, `sides` | a curve through free places with round ends: the limb of a stick figure, a lock, a strap |
| `tube` | `joints`, `thick`, `from`, `to`, `round`, `sides` | a limb, a sleeve, a trouser leg; it bends at its joints |
| `cloth` | `from`, `to`, `out`, `gap`, `closed` | a sheet around the trunk: a shirt, an open jacket, a skirt, the seat of trousers |
| `flat` | `lies` on `trunk` or `face`, `corners` or `at` and `size`, `out`, `over` | a collar, a button, a cheek |
| `cap` | `line`, `thick`, `hangs` | hair or a hat, cut along a line around the head |

Each has a `color`, and most of them:

- `base`: what it is measured from. A joint: on an arm or a hand the axes are those of an arm that hangs straight down, so
  `[0, -0.1, 0]` is 10 cm further along it. A place between two joints, `{ between: ['left_arm', 'left_elbow'], share: 0.5 }`.
  Or a place on the head, `{ turn: 180, high: 0.5 }`. Each point of a `line` may have its own `base` and `on`.
- `on`: what it hangs on. A joint; several with shares, `{ head: 0.3, spine_3: 0.7 }`; `trunk` (hips and spine by height);
  `cloth` (the trunk, and free cloth over the legs below the hips); `tail` (the same, but its sides and back hang from the hips:
  a coat, and what `cloth` with a `gap` is anyway); or `stops`, places along an axis with a joint each. Left out it is the
  joint of `base`, the head, or the trunk.
- `both`: the same on the other side, with left and right swapped in every name.
- `moves`: what a face shape does to it, `{ jaw_drop: { by: [0, -0.02, 0] } }`: slide (`by`), scale (`size`), turn (`turn`)
  about its middle.

**Who sits, sits on their skirt.** Free cloth turns with the legs, and a wide skirt turned so by 90° stood up around them
like a hoop. So `src/draft/lap.ts` measures on the drawn cloth how far it is from the bones in front and behind, and gives its
skinning joints a `lies` (`Drape`): from a lift of 0.6 rad on the cloth comes down to the thickness of the thighs and to the
seat, and nothing changes in a walk. Cloth that ends above the knees lies nearly flat: a cone that is only thinner still rises
to its hem, and one would look into it. Boxes and rings `on: 'cloth'` do the same.

**Vertices.** A box with round edges has 488 of them; with `steps` 4 it has 152, with 2 56 and with 1, a bevel, 24, as many as
a sharp one. A line has 11 vertices in an outline (`sides` + 1), 8 outlines for its ends and 3 from point to point (1 if
`straight`), with up to 4 more around a joint.

A curve (`thick`, `out`, `line`, `trunk.wide`) is a number, points `[at, value]` with straight lines between them, or
`{ eased: points }`, which goes slowly at each point.

`src/draft/tools.ts` has the few sums a look inside of formfolk wants (`lerp`, `smooth`, `blend` of two colours, `sampled` for a curve from
a function): pure, and with the same digits in every engine. `diceOf(person, look)` gives named dice: `dice.chance('curl', 7)` from
0 to 1, `dice.normal('height')` 0 on average and always 0 for a person without a seed, `dice.body` and `dice.face` for
those with seeds of their own.

**What the check holds back,** so that whatever passes gives a whole figure:

- **Vertices** are counted from the numbers before any is made (`src/draft/count.ts`): at most 50,000 for a figure (a puppet has
  about 9,000), and 100,000 moved places, a vertex counted once for each face shape in `moves` (a puppet's own face has
  about 10,000). So no part comes near the 65,536 vertices that a face shape can name.
- **Smallest sizes,** because something is divided by them: 1 mm for a ball, a box, a round flat piece and the thickest place of a
  tube; 1 cm for the head and for cloth from edge to edge; 2 cm for the trunk's width, between its ends, between ankle, hip and
  shoulder, and for the widths between joints. 0 stays possible where it means something: the tip of a tail, a sharp edge.
- **Joints** lie at least 1 mm from the one they hang on, also those from `bones.places`.
- **Measures:** those the look gives, the girths of the trunk and the height of the eyes have to be what `checkFigure` allows.
  What is worked out from the forms (`thigh`, `upperArm`, `shoulders`, `seat`) is a guess and is cut to that.
- `sides` is a whole number; points of a curve and rows of `thick` go up; two points of a line that follow each other are
  1 mm apart.

**What it says** is meant for a program's writer: all numbers that are `NaN` or `Infinity` are one problem with the first places,
the same mistake in more than three forms is one line with a count, and a name that is near no other gets the list of those
there are.

A test changes one field at a time to values that are nothing, tiny, huge or of another kind, and builds what passes.

### People drawn by a program

A look can be a file that is no part of formfolk: `look: blocks.figure.ts` in a person's text, a program whose function gives a
draft (`src/program/`, experimental). `docs/figures.md` (`figureGuide()`) is for whoever writes one. **formfolk runs no code**:
a host finds the file, runs it in a sandbox of its own and hands in the result as a `FigureProgram`, a name and a `make`:

```ts
import { type FigureProgram, programOf, runProgram, usualValues } from 'formfolk'

const look = programOf(person) // { from: 'blocks.figure.ts', name: 'blocks', values: { edge: 0.3 } }, or nothing
if (look) {
  const file = sandbox(await read(look.from)) // the host's own: no import, no clock, no files, a time limit
  const { options } = await file.constants(['options'])
  const program: FigureProgram = {
    name: look.name,
    make: (heard, roll, values) => file.make(heard, roll, { ...usualValues(options), ...values }),
  }
  const { figure, problems } = await runProgram(program, person)
}
```

- `programOf` and `needsModel` may be asked before the person is checked: a look with a mistake in it names no program. An
  option can not be called as something that every object has (`constructor`, `__proto__`).
- **Where the file is, the host says.** formfolk checks only how `from` is written: with `/`, without `\`, `//`, `%`, `:` or
  a line break, up to 200 signs, ending in `.figure.ts`. `../styles/blocks.figure.ts` and `/styles/blocks.figure.ts` pass.
  A host resolves the path against the text's own place and its root, and refuses what leaves the files the person may
  read: do that after resolving, never by looking at the text of the path.
- `runProgram` never throws for what a program does, and `checkDraft` ends with whatever it is given (up to 250,000 values). It goes `heardOf` (the person with every field filled in, and `given`: what
  the text says itself), `make`, `checkDraft`, `buildDraft`. A program that throws is a problem with its `line`, if the error has a
  numeric `line`.
- `roll` gives a number from 0 to 1 for a name, by person, program and name (`rollOf`). A sandbox makes `dice` of it, or takes
  `figureDice(roll)`: `between`, `whole`, `pick`, `chance`.
- What an option may be and whether a value fits it is for the host to check: formfolk hands on what the text says.
- `checkPerson` checks the path (relative, only downwards) and that values are texts, numbers or switches. It says nothing about
  measures there, for only the program knows what it makes of them.

**Trying one out:** `tryProgram(program, { options })` draws `TEST_PEOPLE`, at the usual options and with every option at each end, and
`rehearse` lets each figure walk, speak, sit and wave. The result has every run with its problems, time, vertices and draft, and a `text`
for the writer, where the same mistake of many people is said once. `bun scripts/try.ts <file> --pictures <folder>` does that
for a file here (with a plain `import`: only for programs you know) and makes five sheets: people, faces, moods, a walk, sitting
down. `examples/figures/` has `blocks` (tapering boxes, a square face), `sticks` (lines, a trunk that is not drawn) and `pegs`, the
small one of the guide.

The guide shows the types as they are in the code: `bun scripts/format.ts` copies them into `src/program/shown.ts` and writes
`docs/figures.md`; a test fails when they are stale.

## three.js

`figureObject(figure)` (`src/three/figure-object.ts`): one `SkinnedMesh` a part on one `Skeleton` with a bone for every
skinning joint (88, and 16 more with free cloth) that all hang on the group (flat). `applyPose` writes each bone's
matrix as `T(pos_c) · D_d` with the inverse `T(−rest_c)`;
a nested bone tree would apply a twist twice. Face shapes are added on the CPU for the vertices that move, with new
normals for the triangles around them; three.js morph targets would need 68 targets a part. `joint(name)` is an
`Object3D` that moves with a joint. A test compares three.js's own skinning with `posed`.

### Toon

`shading: 'toon'` (`src/three/toon.ts`) draws each part twice, as paint and as ink. Both patch a material of three.js
through `onBeforeCompile`, so they need the `WebGLRenderer`; skinning, shadows, fog and tone mapping stay three.js's.

- **Paint:** what arrives from all lamps together, shadows included, as a share of what would arrive without shadows on a
  place that faces them all. Over a limit a place is lit, below it is in the shade: one step, however many lamps there are.
  The limit is 0.36, on skin 0.05, because a natural face has many small slopes and gets stains otherwise. The shade is the
  part's colour times three factors for its `material.kind` (`SHADE`), a little more saturated. Lit or not, both get the same
  light (the sky's middle and 0.7 of the lamps), so at night they are dark. An environment map gives no light here, as with
  every `MeshToonMaterial`: a scene needs lamps. Eyes and teeth have no shade.
- **Ink:** a mesh with the part's geometry and skeleton that shows only back faces, pushed out along `inkNormal` by so many
  pixels as `ink` says, at every distance: the size of the drawing comes in just before a part is drawn. On a canvas these are
  the page's pixels, in a render target the target's own: a host that draws into one at twice the size gives twice the `ink`.
  It is set back a little in depth, so that lines under cloth do not show through. It is never more than
  4 mm on the figure, so far away and on small pictures the line gets thinner. Its colour is the part's, nearly black.
- **`inkNormal`** is the normals themselves, the same buffer. Where vertices share a place (soles, boxes, all that forms
  make with hard edges) it is the middle of their normals, or the line would tear open at the edge. Vertices that a face
  shape moves differently do not count as one place, though they touch at rest.
- **Rims:** cloth and hair are open sheets, and a rim seen from the front has no back to push out. It gets a band of its
  own: a small second mesh called like the ink, two vertices for each of the rim's, one of which is pushed on in the
  direction of the cloth. That draws hems, the front of an open coat and the ends of locks.
- **No ink** have eyes, teeth, and the parts called `tongue`, `mouth`, `lids`, `lashes` and `brows` (`hasInk`).
- A part with a material of the host (`material(part)`) keeps its ink, unless that is transparent or not visible when the
  object is made: the ink would be a solid shape behind it. `ink: 0` leaves out all ink.

## The pack

`packFigure(figure)` gives bytes, `unpackFigure(bytes)` the figure again (`src/figure/pack.ts`): what a server builds
once and a stage draws. Nothing in it is compressed, so reading is one synchronous call that needs typed arrays only;
`gzip(bytes)` and `gunzip(bytes)` (the streams every engine has) are for the way and the cache.

`FFIG`, a version (1), the length of a JSON header, the header, then the blocks in a fixed order, each filled up to
four bytes. In the header: name, model id, manner, the measures (keys sorted), the joints' names and parents, the
skinning table, and for each part its name, material, counts, `moving`, the step of its positions and the table of
its face shapes. The blocks: the joints' rest places, axes and the skinning fractions as float64, then part by part:

| Block | Type | What |
| --- | --- | --- |
| positions | int16 | steps of 0.05 mm around (0, 1, 0); twice that until everything fits |
| normals | int8 | × 127: half a degree |
| colours, joints, weights | uint8 | as they are |
| index | uint16, or uint32 above 65,535 vertices | as it is |
| shape vertices, shape deltas | uint16, int16 | deltas in steps of 0.01 mm |

What an actor reads (joints, measures, manner, name) comes back to the last bit, so an actor on the read figure gives
the same poses. Positions are off by at most 0.025 mm, and packing what was read gives the same bytes again. The same
figure gives the same bytes in Bun and Node (a test pins the bytes of a small one); which bytes `gzip` gives is the
engine's. Reading checks magic, version, lengths and that every index points at something, and says what to hand in.

A dressed person is about 1.9 MB (1.0 MB gzipped), of which 0.8 MB are the face shapes of skin, teeth and tongue.
Two ways to save them: `packFigure(figure, { face: false })` for somebody whose face never moves, and
`packShapes(figure)` once (`FFSH`, 0.8 MB, 0.34 MB gzipped) with `packFigure(other, { shapes })` and
`unpackFigure(bytes, shapes)`: a part whose shapes are byte for byte in there leaves them out and names their hash.
That holds for everybody whose `style` leaves head and eyes alone; a styled head moves further and keeps its own.

**Who can share.** Only figures with the same `figure.model`: the fine and the coarse body have different vertices, so a
host that uses both keeps one `packShapes` for each. Puppets share nothing, hardly ever even with each other, as a face is
sized with its head; theirs are small (78 kB of about 350). A host with both looks therefore packs the shapes of one natural figure and
may hand them in for everybody: `packFigure(puppet, { shapes })` gives the same bytes as without, and `unpackFigure` needs no
shapes for a puppet, so a stage that shows puppets only need not load them.
Packing takes about 20 ms, reading 10 to 30 ms.

## The judge

`judge(model)` (`src/model/judge.ts`) is what `checkPerson(given, { judge })` asks, for natural people only: a puppet does
not grow from the model, so `checkPerson` gives the puppet's own notes (`src/puppet/notes.ts`) and never calls the judge. A host can
hand it in for every text. Asked directly, `judge(model)(person)` answers for the natural body, whatever `look` says. It solves the body without a seed
and takes its distance from the average person in deviations: for one measure that is how many of its own deviations
it is off; every further measure counts less (four more double what is allowed); a single mode beyond the limit counts
too. Over 3.5 it warns about the one measure that, left out, brings the body nearest, and proposes its nearest value
that the model knows. Faces the same with 4.5. `docs/pictures/far-from-the-model.png` shows bodies at that limit.

## The file

`data/body.bin` is gzip of: `FFBD`, a version (1), the length of a JSON header, the header, then blocks the header
names. In the header: `id`, `step` (0.05 mm), `centre`, the names of joints, modes, shapes, groups and limbs, the parts
(`start`, `count`, `moving`, `indexStart`, `indexCount`), parents, the skinning table, measures (`girth`: edge points of
a cut; `span`; `path`), landmark points and the fields of the face as sums over them.

| Block | Type | What |
| --- | --- | --- |
| `positions` | int16 | the average person in steps around `centre` |
| `index` | uint16 | triangles of all parts |
| `modes` | int16 | 103 modes × vertices × 3: 20 bone, 40 body, 40 face, 3 eyes; one deviation each |
| `joints`, `jointModes`, `axes` | float32 | 64 joints, what the modes do to them, each bone's axis |
| `skinJoints`, `skinWeights` | uint8 | four of 88 a vertex, weights sum 255 |
| `shapeVertices`, `shapeDeltas` | uint16, int16 | the 68 face shapes, only where they move something |
| `groups`, `limb`, `along`, `around` | uint8, uint16 | regions and where on the body a vertex is |

`uv run scripts/data.py --gnm <folder>` makes it from GNM 4.0 (checksums pinned) and writes `src/model/names.ts`; with
`--reference <clone of google/GNM>` also `data/posed.json`. Two runs give the same bytes. What it changes against GNM:

- 37,105 → 19,983 vertices with meshoptimizer (`scripts/simplify.ts`). Kept whole: what a face shape moves by more
  than 1 mm, the lips, eye sockets, teeth, the face's landmarks. The cornea is left out (a second shell over the eye).
- The 20 bone modes are GNM's skeletal modes made symmetric (0.9992 of the variance); 40 of 127 body and 40 of 189 face
  modes.
- The gums are moved to 9 mm under the skin where they were nearer (a smile pressed the chin's skin through them).
- GNM's feet have no toes. Its group of the soles misses the lowest vertices by 2 mm, so the floor is the lowest skin.

`--coarse` writes `data/body-coarse.bin` (1.1 MB) instead, and nothing else: the same body with 8,001 vertices, for
faceted shading and for people far away. `readModel` reads it like the other; it has its own `id`. Only what a face
shape moves by more than 8 mm stays whole (lips and eye sockets too), the teeth keep a third and the tongue a fifth
of their vertices. Clothes, hair, brows and lashes are made on it as on the other, so a dressed person has about half
the vertices and bytes and is built in a third of the time. What it costs: the edges of clothes are more angular,
since they follow the skin's triangles (necklines, a jacket's front), and from near a smooth face shows slight
creases. The measures are taken on its own mesh: the chest's level is searched on each body and comes out 2 cm
lower here, so `chest` and `underbust` name slightly different cuts (on the average person 1.7 and 5 cm less) and a
person who gives them is a little different on the coarse body; all other measures agree within 4 mm.
`docs/pictures/body-fine.png` and `body-coarse.png` show both.

## Pictures without a screen

`bun scripts/shot.ts <person.yaml | "{…}"> … --out sheet.png` grows people in Chromium's headless shell (software
WebGL, no window) and writes one sheet: people × views, and a row for each `--pose`, `--mood`, `--shape` or `--shading`
given several times. About 3 s to start and 0.2 s a picture. The head of the script lists views and options;
`docs/pictures/README.md` has the commands of the pictures there.

**Comparing a pose with a picture.** `--grid 8` lays numbered squares over every picture of a sheet, the same in each,
so what a thigh or an arm fills can be counted in one and in the other. `--under drawing.png` lays a picture (a
drawing, a photo, an earlier shot) over every view at half strength, whole and in the middle, and the view `picture`
shows it alone: `--view picture,side --under drawing.png --grid 8` (`docs/pictures/shot-grid.png`). A limb that looks
wrong shows there before anybody changes joints or weights: is it too short, or only bent another way? The picture is
not moved or scaled to fit: cut it to what the view frames.
