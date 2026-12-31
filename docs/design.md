# formfolk: the design

Why formfolk is built the way it is, what was measured before, and what is still to come. How the code works is in
`internals.md`, the format field by field in `format.md`, where things stand in `status.md`.

This began as a plan, written on 2026-12-28 before anything was built and reviewed by two other models (Gemini and
Codex), and was brought up to date after the first build. **Measured** = run then; **read** = in a source or its docs;
**assumed** = not checked. The scripts behind the numbers are in `evidence/`.

## 1. What it is

A person is a small text file. The same text always gives the same 3D person, and a few lines of code make them walk,
look, smile and sit in a film.

```yaml
name: Anna
body: { build: woman, height: 1.68, waist: 0.74 }
face: { nose: { width: -0.5 }, jaw: { width: 0.8 }, eyes: { color: "#5b7f95" } }
skin: { color: "#d9a07e" }
hair: { style: bob, color: "#5a3825", part: left }
wear:
  - { kind: shirt, sleeves: 0.35, color: "#c8553d" }
  - { kind: trousers, color: "#2f3e55" }
  - { kind: shoes, color: "#e8e4da" }
```

```js
const anna = createActor(buildFigure(person, model), { at: [3, 0, 0], facing: 270 })
const there = anna.go({ at: 0.5, to: [0.4, 0, 0.6] })
anna.look(fox.headAt, { at: there - 0.8 })
anna.feel('happy', 0.8, { at: there + 0.3 })
```

Why: films can be three.js code that an agent writes (Contexter's are, and it is the first host formfolk is meant
for). Such a stage has animals with acting helpers and no people. An agent can't model a person in code, and a
downloaded character can't be changed by text.

**The aims:** everything declarative, as text; a few settings that turn deterministically into a complex character, so
an agent spends few tokens; usable in films; a package of its own, like formhouse.

**Not the aim:** photoreal people, a sculpting editor, the likeness of a real person, a game's character controller,
cloth simulation.

## 2. Decisions

| Question | Decision | Why |
| --- | --- | --- |
| Where | own npm package, own repo, MIT | any host can use it |
| Relation to formhouse | siblings, neither imports the other | the house knows where a seat is and how high, formfolk how a body sits; the host joins them |
| Body model | **Google GNM Body v4** (Apache 2.0) | drawn beside Meta's MHR: clearly better figures, real eyes, teeth and tongue; MHR is one closed skin without them |
| Existing character tools | none forked; own code | their formats and UIs don't fit, and the best hair and faces around rest on MetaHuman data under Epic's EULA |
| How a body is described | by measures in metres, solved to the most likely body that has them | no opaque sliders; measured, section 3 |
| Look | a setting, not a decision: `style` goes from natural proportions to a cartoon, shading is smooth, faceted or toon (flat colours and ink); clean colours, no skin textures | needs no photos, and a host with low-poly animals can match them |
| Between server and stage | own small binary pack, not GLB | both reviewers agree; 68 sparse face shapes would become dense morph targets |
| Face shapes | added on the CPU | few are active at a time; no 68-layer texture per person |
| Walking | planned footsteps and leg IK; the rest of the body by code today, by clips later | clips alone slide as soon as leg length, speed or path differ |
| Tools | Bun for everything, Python only for the one script that reads GNM's files | one tool; the data script needs numpy |

## 2b. The family it belongs to

formfolk is one more member of a family: **things as text that an agent writes, a program checks, and a person looks
at**. Consistency with the others counts more than a clever idea of its own: whoever knows one kind of file should
guess the next one right.

| Thing | File | A program that yields the same data | Grown, checked and drawn by |
| --- | --- | --- | --- |
| CAD part | `.cad.json` | `.cad.ts` (inputs with min and max, returns the recipe) | formcad |
| House | `.house.json` | a piece of furniture can keep the programs that made it | formhouse |
| Place (a village) | `.setting.yaml` | a style: `house(plot, dice) => House` | formhouse |
| Film | an HTML file with a stage script | is one | the host's stage |
| Circuit board | `.circuit.tsx` | is one | tscircuit |
| **Person** | **`.person.yaml`** | **clothes, hair, casts: below** | **formfolk** |

### What they have in common, and what follows for formfolk

1. **A small declarative file is the truth; what grows from it is never stored.** Same file and same version of the
   library: same thing, in the browser and on the server. So a host keeps a figure only in a cache.
2. **The library owns the format, the host reads files.** A host's docs say "the fields are formfolk's" and repeat
   nothing. Same names for the same jobs as in formhouse: `checkSetting` → `checkPerson`, `describeSetting` →
   `describeFigure`, `buildSetting` → `figureObject`.
3. **`version: 0` or left out means trial:** it promises nothing, another release may grow another person.
   `version: 1` starts the promise, when films depend on it.
4. **Dice have names, not a stream.** Every number of chance is a hash of who asks (`chance(seed, 'body', 7)`), so one
   more decision never shifts the others.
5. **Errors say what to write instead, and a planned field says that it isn't there yet** instead of "unknown".
6. **Exceptions by name beside the seed:** grow the many, set by hand what matters.
7. **An agent needs pictures.** In a test with village styles valid came easily, good looks only after two rounds
   with pictures. A picture tool is part of the feature, not an extra.
8. **People watch and change the file too:** text on the left, the thing on the right, the last good one stays while
   the text has a mistake.

### Where programs come in

The line for new kinds of files: *a declarative file, and optionally a program that yields the same data*, rather than
ever more fields. The tests behind it: with changed inputs a small model was right in 68 of 68 checks with scripts
and 42 of 68 with recipes; three models wrote village styles without one invalid house.

| Program (names open) | Gets | Yields | Instead of |
| --- | --- | --- | --- |
| `.wear.ts`: `wear(body, dice)` | the measures, landmarks and limbs of one body | `Piece[]`, checked like the built-in ones | a list of garments that never ends: uniforms, armour, a kimono, a spacesuit |
| `.hair.ts`: `hair(head, dice)` | the scalp and its landmarks | `Lock[]` | ever more styles |
| `.folk.ts`: `person(place, dice)` | number, place and role of one in a crowd | a `Person`, through `checkPerson` | writing thirty files for a village |

The contract: one plain function, called once per person, no memory between calls, named dice, no network or files, a
time limit, run in a sandboxed script runtime. A person whose program fails gets plain clothes, and the error is
reported.

What was done about it from the start, because it costs almost nothing: the built-in garments and haircuts are
themselves such functions (fields in, `Piece[]` or `Lock[]` out), and only one part of the code turns those into
meshes. So programs can come later without a rebuild. Before they are built: the same test as for the village styles
(three models, one task, three rounds with pictures, a person looks).

### Other styles of people (idea and first experiment, 2026-12-28)

Today there is one body, GNM's, and `style` turns dials on it (head, eyes, hands, feet, `plain`); a host can add its
own materials and faceted shading. That reaches from realistic to large-headed and low-poly, not further: a puppet with
a large round head, a block person or a stick figure is another body, not this one bent.

What already carries other bodies is the `Figure`: parts of any shape, joints by name at any place, face shapes by
name. An actor reads leg lengths and hip height from the joints, so the same orders move a figure of any proportions,
and `figureObject` draws whatever parts there are. What is bound to GNM: `buildFigure` (one builder), the makers
(clothes and hair wrap GNM's skin) and the measures in a figure.

So a style in this sense is *a builder: a `Person` in, a `Figure` out*, with its own makers and, if it moves
differently, its own gaits and manners (those are data already). The same person text and the same orders, another
look. Steps, in this order:

1. One second builder written by hand in this package, far from the first (puppets: a large round head, a small body, a
   mouth and eyes that are a few shapes), to find what the contract must say: which joints a figure
   must have, which face shapes an actor may count on, what a person's fields mean where there is no waist to measure
   (a field that a style cannot show warns, it is no error).
2. Then name the choice in the person's text (**done:** `look`, see "In the text") and check a built `Figure` like any
   other data (**done:** `checkFigure(figure)` says what is wrong with one: the 64 joints in the order of `JOINTS` and parents
   first, joints of free cloth, parts whose numbers fit each other, weights that sum, face shapes, measures; and an actor
   refuses a figure whose joints are not so).
3. Then a style as a program, by the contract above: `figure(person, dice)` yields a figure as data, checked. Not before
   two builders exist: one cannot tell from one what is general. **Half done:** the data is there and the puppet is made
   of it, see "A look as data"; running somebody else's program is not.

A style with other dials brings them as data: a schema of its own fields (numbers with ranges, choices, colours,
switches, each with a default and a sentence; a small subset of JSON Schema, so that a slider and a message that says
what to write instead can always be made from it). The person's text then has fields every style understands (name,
seed, colours, hair, clothes by kind, manner), so one person can be shown in another style, and the style's own fields
in a block of their own. The test page's sliders are made from `PERSON_SCHEMA` already; they would be made from the
common schema plus the style's.

Because the same text gives the same figure, the package can do for any style what a person would otherwise write:
a sheet for each field (lowest, usual, highest), and a check that builds the style at the ends of every field, runs
every order and looks for broken numbers, weights and limits of size and time. That is what an agent that writes a
style gets back.

Whether a program should yield vertices at all: **no** (see "A look as data"). Garments and haircuts yield `Piece[]` and
`Lock[]` and one part of the code makes meshes; a style likewise yields shapes (a turned profile, a flat outline, an
ellipsoid, each bound to joints), which is less to get wrong and little work for a sandboxed runtime.

#### What the first experiment found

`buildPuppet(person)` (`src/puppet/`, experimental) is step 1: a large round head, a small body, a face of a few flat
pieces, no body file. The idea began as flat cut-out people; they became round ones because a stage's camera looks from
every side. `createActor`, `figureObject`, the pack and `scripts/shot.ts --look puppet` take its figures, and
nothing in `src/act` or `src/three` was changed for it (sitting was mended afterwards, see the table). Sheets: `pictures/puppet-*.png`. So the plan holds: a style is a
builder. What it has to keep to is written nowhere but in the code that reads a figure, and part of that is GNM's:

**Joints.** An actor finds them by name. Without one of these it throws or gives a wrong pose: `hips`, `spine_1` to
`spine_3`, `neck`, `head`, on each side `shoulder`, `arm`, `elbow`, `hand`, `leg`, `knee`, `foot`, `toe_base`, the eyes, and
`_1` to `_4` of four fingers. Only the thumbs are read by nobody. `hips` is the first joint and the only one without a
parent. The puppet has all 64 and moves vertices with 25 of them (and up to twelve joints of free cloth):

- Fingers: a mitten closes with the index finger, because `point` keeps that one straight and `fist` bends it; the other
  three and the tips are places inside the mitten. An actor that skipped fingers a figure has not would save 32 joints.
- Eyes: they only say where somebody looks from. Without them nothing threw, but the eyes' turn was written over that of
  the hips (`Frame.set` with a joint that is `undefined`), and the whole body turned instead. Since then `createActor`
  refuses a figure that lacks any of the 64 and names them, the thumbs included, and one whose joints are in another
  order than `JOINTS`: one rule, and a thumb that an actor bends one day breaks no figure.
- Toes and heel: a foot rolls about the joint of the toes and about a heel that `rigOf` puts 0.4 of the way from ankle to
  toes behind the ankle; the tip is taken to be 0.45 of it in front. A shoe has to be drawn to those numbers.

**Face shapes.** Feelings, `say`, `look` and blinks use 46 of the 68: `brow_lowerer`, `inner_brow_raiser`,
`outer_brow_raiser`, `cheek_raiser`, `lid_tightener`, `upper_lid_raiser`, `eyes_closed`, `eyes_look_down`, `_left`,
`_right`, `_up`, `nose_wrinkler`, `lip_corner_puller`, `lip_corner_depressor`, `lip_pressor`, `lip_pucker`,
`lip_stretcher`, `lower_lip_depressor`, `upper_lip_raiser` (each left and right), the four `lip_funneler`, and
`jaw_drop`, `lips_toward`, `chin_raiser_b`, `mouth_left`. A shape that a figure lacks does nothing. Who is told:
`checkFigure` warns of each of the 46 (`ACTED_SHAPES` in `formfolk/act`) that no part moves with, and the order
`face: { shape: tongue_out }` answers a puppet that nothing shows; it is no error, the same orders play for every look. Shapes add up in straight lines, so a flat
piece that slides over a round head needs room under it.

A look comes twice, as a turn of the eye joints and as the `eyes_look_*` shapes (meant for GNM's lids). The puppet
slides its pupils with the shapes and lets no vertex follow the joints; who used both would look twice as far.

**Measures.** An actor reads `eyeHeight`, `inseam`, `thigh` and `seat`, and they must be those of the figure that came out, not
those of the text: Carla's text says an inseam of 0.87 m, her puppet's legs are half of that, and her steps with them.
`height` and `soleHeight` make sense too. The other eight are filled in because the type wants them; `neck` (there is
none) and `underbust` say nothing.

**The person's fields.** Everybody means the same by name, seed, colours, hair by style, clothes by kind, `manner` and
`height`. Girths and fields of the face are read as *how far from the average* and shown larger than life; `style` is taken
by half, as the head is large already. No place in this style have `body.neck`, `body.underbust`, `face.jaw.chin`,
`face.cheeks.width`, `style.plain`, a `neck: v` over another top and some hair fields of some styles. `checkPerson` says so as warnings
for a person with `look: puppet`, and leaves out what holds for natural bodies only: the ranges of the measures and the
body model's judge. What is missing: a kind of warning for a field that does not show (they go under `measure`, `face`,
`hair`, `wear` now).

**What is bound to GNM's body,** and what would have to change:

| Where | What | Instead |
| --- | --- | --- |
| `hips.ts`, `actor.ts`, `body.ts`: seats | the hip joint was put 0.085 · leg length / 0.8 over the seat: the thickness of GNM's thigh. Anna's puppet sank 3 cm into a seat of her size | **solved:** the optional measure `seat`, from the hip joint down to what one sits on |
| `sit` on a seat of a house | the feet stayed on the floor, so legs that are too short held the hips down: 9 cm into a chair of 0.45 m | **solved:** the feet leave the floor when the seat is higher than the legs reach, for people of the GNM body too |
| `body.ts`: hands on the thighs | arms had to reach a thigh and the belly must not be in the way; a stout puppet had its hands in its belly | **solved** for arms that are too short: they rest beside the hips. Nobody looks at the belly itself |
| `gestures.ts`: keys as directions | `wave` and `arms-up` do not know how wide the head is: a hand goes into the hair | a radius for the head, or gestures of the style's own |
| `gestures.ts`, `pose.ts`: fingers by name | throws without them | skip what is not there |
| `figure-object.ts`: `joint(name)` | looks the number up in GNM's list, not in the figure: another order of joints gives another joint | look it up in `figure.skeleton` |
| `Pose.shapes`, `Part.shapes` | numbers into GNM's 68 names | keep the list as the common one: it is a good one |
| `Part.material.kind` | six kinds, checked by the pack | enough so far |
| `parts[0]` is the skin of the whole body | the camera of `scripts/shot.ts` and the test page frame by it; `shot.ts` takes all parts of a puppet now | frame by all parts |

**What the contract should say,** so that a figure can be checked like data:

1. `skeleton.joints`: the names above, each once, in the order of `JOINTS`, parents first, `hips` first and alone without a
   parent; finite places, `axis` of length 1; the bones of arms, legs and hands and from ankle to toes longer than nothing.
2. The A-pose: looking along +z, the person's left at +x, arms 45° down, soles at y = 0; the left side mirrors the right.
3. Feet drawn to the joints: heel and tip where a foot rolls, nothing under y = 0.
4. Parts: positions, normals, colours, joints, weights of one length; weights sum to 255; triangles and joints that exist;
   at most 256 skinning joints and 65,535 vertices that shapes move; closed list of materials.
5. Face shapes from `SHAPES`, `moving` covers them; said which of the 46 a figure has not, as a warning.
6. Measures of the figure itself: `height`, `eyeHeight`, `soleHeight`, `inseam`, `thigh`, and `seat`; all others optional.
7. A sheet and a run: every order once, no broken numbers, soles within 3 cm of the floor; limits of size and time.

**In the text:** not in `style`, whose numbers are dials of the GNM body, but one word at the top, `look: puppet`; left out
it is `natural`. `buildFigure` goes by it, and `Figure.model` carries the builder's id, `puppet-1`. Still a plan: a block
of the look's own fields under its name. Looks that a host brings are programs: `look: blocks.figure.ts` (below).

**Size.** Anna as a puppet has about 8,900 vertices and 14,400 triangles in 350 kB packed; from the fine
body 35,000, 53,400 and 1.86 MB (0.93 MB), from the coarse one 17,400, 26,800 and 0.98 MB (0.50 MB).

**Shapes or vertices?** All of it is made by four things: a skin over rings, a ball, and a flat piece laid on a
surface, with or without sides, each with what it hangs on. That speaks for a program that yields shapes.

#### A look as data (2026-12-29)

Built: `Draft`, `checkDraft`, `buildDraft` (`src/draft/`), and the puppet as a function `puppetDraft(person, dice)` that
yields one. `internals.md`, "A look as data", has the fields and an example. A program yields **forms, not vertices**. They are called
forms because *shape* already means a face shape here.

**What the data is.** A few proportions for the joints; a head and a trunk, the two surfaces that everything else lies on; a
face said by places, sizes and colours; and parts with forms of seven kinds. `rings`, `ball` and `flat` are what the puppet
was made of. `tube`, `cloth` and `cap` were functions around them that every look would write again (a limb that bends, a
sheet that hangs over the legs, hair cut along a line). `box` is new, for block people. Two things save the most writing:
a form at an arm is written as if the arm hung straight down, and `both` does the other side.

**What stays built in.** The face: a look says where eyes and mouth are, formfolk moves them. Lids and lips are curves
that change with dozens of shapes and add up; as data they would be offsets for each vertex. Free cloth over the legs, the
way hair falls in below the chin, and the bell of the trunk are built in too, each behind one word or a few numbers.

**What the puppet showed.** It was 1,934 lines in `src/puppet/`; as a look it is about 680 (body, clothes and face 376, hair
193, sizes 108). One puppet is 5 to 9 kB of JSON in 15 to 44 forms. All hair but `bald` is a `cap`, for three styles with balls
or rings on it; for four of them (`crop`, `side`, `bob`, `long`) the hairline is a curve of 45 or 89 points that a function of three
lines gives. Against `puppet-0` no visible place moved more than 2.8 mm (a collar's edge), hair caps, skirts, shoes and faces
less than 0.3 mm; joints and measures are the same.

**A program in a sandbox** is built since (`src/program/`; `internals.md`, "People drawn by a program"). Two agents wrote a kind of
people each as one file, blocks and stick figures, and what they stumbled over shaped it:

- The text names the file, `look: blocks.figure.ts`. The host finds and runs it: formfolk has no sandbox and wants none.
- The person is handed over with every field filled in. A program that reads `person.face` as a few numbers, or has to know
  what is usual, was the most common mistake. `given` says what the text said itself.
- Forms that were missing: a line through free points, boxes that taper and cost less, angular faces, cloth that lies on a lap.
- A program needs its few sums (`lerp`, `clamp`) in its own file: a sandbox loads nothing.
- What does not show: the puppet's list is written by hand (`notes.ts`). A look could say which fields it read; a proxy
  around the person would know without being asked.
- Limits: the check has them for lists, sizes and all vertices together, so building takes well under a second. The program that
  yields the data needs its own for time.
- A sheet and a run of every order for whoever writes a look, as "What the contract should say" has it. `checkDraft` sees no feet
  that float and no arm inside a trunk: that takes a picture.
- Block people: eyes and mouths are round, there are no square ones. Limbs of boxes show a gap or an edge at the elbow when they
  bend. A `cap` on a box with sharp corners lets them through; one with round edges, or hair made of boxes, does not.
- Stick figures: a tube ends where its last joint is, so a neck goes on to `head` or stands off from it.

### How they meet in a film

formfolk knows none of the others; the host joins them.

| From | To formfolk |
| --- | --- |
| the ground of a place (formhouse: x east, y north, z up; three.js gets `(x, z, −y)`) | `ground` |
| a house's furniture and its seat heights | a seat for `sit` |
| the ways through a house or a place | `via` |
| a CAD part | something in a hand or on a head: `joint('right_hand')` |
| a song's beats | seconds for `at` |

## 3. What was measured

Before the build, with throwaway scripts (`evidence/`).

### Bodies from measures

`solve.py`: give height and any girths and take the most likely body that has them.

| Asked | Height, chest, waist, hip in the result | Largest mode |
| --- | --- | --- |
| 1.92 m, chest 108, waist 86 | 1.920 / 1.080 / 0.860 / 1.026 | 2.2 σ |
| 1.75 m, waist 115 | 1.750 / 1.227 / 1.150 / 1.156 | 1.9 σ |
| 1.65 m, 86 / 70 / 106 | 1.650 / 0.860 / 0.700 / 1.060 | 1.5 σ |
| build woman | 1.630 / 0.979 / 0.846 / 1.013 | 1.1 σ |
| build man | 1.749 / 1.072 / 0.927 / 1.027 | 0.5 σ |
| woman, 1.68 m, waist 74, seeds 1, 2, 3 | 1.680, 0.740 each time; the rest differs | 1.5 to 2.0 σ |
| 2.05 m, waist 55 (nonsense) | reached | 3.6 σ, so a warning |

Given measures are hit to 0.1 mm in 2 to 4 steps. The girths are horizontal hulls at a fixed place of the template,
not where a tailor would measure.

### Faces

The 68 named shapes belong to GNM's head model, whose vertices are in another order than the body's. **The whole map
is solved, exactly:** the 9,431 moving vertices match by their 383 expression vectors with difference 0; from there
the rest of the skin follows over shared triangles without a contradiction; eyes, teeth and tongue match by position.
Result: 17,821 of 17,821 vertices, 35,324 of 35,324 triangles (`scripts/head-to-body.npy`).

### Fewer vertices

Simplifying by the rest shape alone tears the face when it smiles. Keeping each vertex that a face shape moves works.
meshoptimizer keeps a subset of the vertices, so one index list cuts every table.

| Vertices | Model, gzip (bones, 40 body, 40 face, 3 eyes, 68 shapes; steps of 0.05 mm) | One bare figure in 16-bit positions |
| --- | --- | --- |
| 37,105 | 4.1 MB | 2.2 MB |
| **about 20,000** (what `body.bin` has) | **2.5 MB** | **1.4 MB** |
| about 12,500 | 1.8 MB | 1.1 MB |

The first 40 modes hold over 93 % of the body's variance and about 87 % of the face's.

### Drawing on one core

On a film stage that draws without a graphics card (software WebGL, 960 px), with an animal, shadows and stand-ins of
20,453 vertices, 88 bones, 8,000 vertices moved on the CPU and new normals each frame. The computer was busy, so only
the order of magnitude counts:

| In the picture | Per frame after the first |
| --- | --- |
| the animal alone | 1.2 to 1.7 s |
| and one person | 1.7 to 3.1 s |
| and three people | 3.5 to 5.7 s |
| three people of 12,638 vertices | 1.3 to 1.8 s |

A picture for an agent stays usable. A viewer's film is drawn by their browser with a graphics card; one core counts
only for pictures made on a server.

## 4. The sources

### GNM Body v4 (preview of 2026-12-21)

`https://huggingface.co/google/gnm-v4/resolve/main/v4_0/` has `gnm_body.npz` (78.7 MB), `gnm_head.npz` (53.8 MB),
`gnm_openxr_head.npz` (33.6 MB) and `checksums.sha256`. Code and guide: `github.com/google/GNM`,
`gnm/shape/README_BODY.md` (read at 69a73d4e).

- 37,105 vertices, 37,000 quads (74,000 triangles), metres, y up, A-pose, 1.708 m, feet on the ground.
- **Linear, then skinned:** `vertices = template + identity · 352 + expression · 383`. No pose correctives: strong
  bends lose volume.
- **Joints are linear too:** `joints = template_joint_positions + identity · joint_identity_basis`. Use the whole
  basis: `skel_*` alone moves the 62 body joints, but `body_*` and `face_*` move the two **eye** joints. Forget that
  and eyes roll out of their sockets.
- Identity by name: 61 `skel_*` (0 = as the template, +1 = doubled), 100 `body_*`, 100 `face_*`, 80 `teeth_*`, 8
  `hand_*`, 3 `eyes_*`. Look indices up by name.
- `skeletal_pca_mapping`, 61 × 61: `skel = z @ mapping`, **rows are modes**. Left and right differ by up to 0.021.
  Averaging the columns breaks the orthonormal modes, so average, then take the eigenvectors of `AᵀA` again, scaled
  by the root of their eigenvalues: 20 modes keep 99.9 % and both sides are equal to 1e-15.
- **No jaw bone.** `jaw_drop` moves skin, lower teeth, gums and tongue: every part needs its face shapes, not only
  the skin.
- 53 vertex groups (irises, pupils, scleras, lips, brow regions, ears, hands, `mouth_sock`, …), `mirror_indices`.
- `eye_exteriors` is the cornea and hides the iris: left out.
- 454 vertices have five influences; dropping the fifth loses at most 0.02 of weight.
- **Adults only,** mostly North America and Europe (read, "Limitations"). No children, no labels for sex or age.

**Its rig, exactly** (measured: differs from GNM's own code by at most 0.0009 mm over five random people and poses).
64 control joints, 88 skinning joints. With turns `R_j` relative to the A-pose in model axes, not in bone axes:

```
W_j   = W_parent(j) · R_j
pos_j = pos_parent(j) + W_parent(j) · (rest_j − rest_parent(j))          root: rest_hips + translation
skinning joint d follows control joint c = control_joint_indices[d]:
  k = twist_driver_indices[d];  if k = −1:  D_d = W_c
  s = twist_fractions[d] − 1  if k = c,  else  twist_fractions[d]
  D_d = W_c · rotation(axis_c, s · θ),   axis_c = third column of bone_aligned_template_joint_orientations[c]
  θ = twist of R_k about axis_c = 2 · atan2(q.xyz · axis_c, q.w), in (−π, π]
vertex = Σ weight_d · ( D_d · (v − rest_c) + pos_c )
```

A child hangs on `W`, never on `D`, so taking the twist out of the upper arm does not take it from the hand. That is
why the three.js bones are **flat** (section 10). One reviewer wanted elbow and knee to get back the twist in one bone
tree; flat bones, as in GNM's own code, don't have the problem, so a `Pose` has 64 turns, not 88.

### Motion

Not used yet: all motion is made by code. The candidate for clips is Quaternius' Universal Animation Library (CC0,
one humanoid rig, GLB, with and without root motion). Read on its pages on 2026-12-28, nobody has looked inside: the
free library has 45 clips, the larger ones ("120+") are paid; the free Universal Base Characters have 2 bodies and 5
haircuts and say nothing about face shapes.

A second source, noted on 2026-12-28 and not looked into: the motion capture database of CMU's Graphics Lab
(mocap.cs.cmu.edu). 2,605 recordings of 144 people in six groups (walking and running, sports, dance, everyday acts,
two people together), as ASF/AMC and C3D, and as BVH converted by others. It is recorded motion, not an animator's
clips: 120 frames a second from a marker system of the early 2000s, one skeleton per person, no fingers, no face, and
it wants cleaning (feet slide, some takes jitter). The people are not named, and only their joints are there. Its
terms as its page had them, to be read there again before anything is taken: free to use, also inside products that
are sold; the data itself may not be resold, converted or not; a line of thanks is asked for. Three uses, cheapest
first: a measure for motion by code (hip, knee and arm over a step of a real walk and a real run, against ours), clips
after the same retarget as Quaternius', and later examples for a generator of motion. Not by way of AMASS: that is the
same motion in SMPL's parameters. For looking through data sets of motion, Kaggle's MCP server is in this repository's
`.mcp.json` (it asks for a login with Kaggle when a tool needs one).

### What a film stage asks of it

A host that plays films written by agents runs them in a sandbox, and formfolk has to fit into it. Typical, and true
for the first host: the film's script has no imports, no network, no `eval`, **no WebAssembly**, a seeded random and
no clock; the files of a film have a budget of some megabytes; the picture is a function of time alone, asked in any
order. What follows: no solver and no decompression in the stage (section 5), an actor that is a pure function of its
orders and a second (section 9), and a packed figure small enough that several fit into a film.

## 5. Architecture

```
person text ── parse (host) ──> Person ── checkPerson ──> Problem[]
                                  │
                      body.bin ───┤ buildFigure                      formfolk         no three.js, no files
                                  ▼
                               Figure ── packFigure ──> bytes ── unpackFigure ──> Figure
                                                                                    │
                                                 createActor ───── poseAt(t) ───────┤   formfolk/act     no three.js
                                                                                    ▼
                                                                figureObject ── applyPose   formfolk/three
```

**The server builds, the stage plays.** A host's server turns a person's text into a packed figure and caches it by
text, package version and model id. The sandbox gets something it can draw: no 17 MB of shapes, no solver, no
decompression. Almost half of a packed figure is the 68 face shapes, which are the same for everybody: deliver them
once per film.

| Entry | Holds | May import |
| --- | --- | --- |
| `formfolk` | format, check, model, solver, garments, hair, figure | nothing |
| `formfolk/act` | orders, walker, feelings, gestures, pose | the core |
| `formfolk/three` | a figure as three.js objects | the core, three (optional peer) |
| `formfolk/body.bin` | data, read by the host | – |

No `/agent` entry: a person is 10 to 30 lines, and an agent edits text better than through a tool. It needs the
check, a picture and `describeFigure`. The rules of the code are in `AGENTS.md`.

**Axes and units everywhere:** metres, seconds, degrees in the API, y up, `facing: 0` looks along +z, positive turns
to +x (so 90 is +x, 270 is −x). Quaternions `[x, y, z, w]`. `left` and `right` are the person's own.

**Determinism.** Same text, same package: same figure. Chance comes only from named dice, sums have a fixed order,
nothing iterates over keys of unknown order. Today that holds within one engine: hair and clothes use the engine's
`Math.sin`, which may differ in the last bit between engines. The promise on **bytes**, equal in every engine, comes
with the pack (it rounds), and then needs an own module for `sin`, `cos` and the like in building. Acting may use
`Math.sin`; there equal to 0.01 mm is enough.

## 6. The format

Field by field: `format.md` (generated from the one table in `src/person/shapes.ts` that also feeds the check and the
JSON Schema). The reasons:

- **Body in metres, face in deviations.** People know a waist, nobody a nose width. Both go through one solver: a
  face field is a signed distance between landmarks.
- `build` is a place among the model's people: the most likely woman, man or person, from where the measures move
  the body. Its flesh is a few modes of the model chosen by eye (the model has no labels for the sexes), its frame is
  from memory of ANSUR II (US Army, 2012): look those numbers up.
- `seed: 0` is a seed like any other, so a loop from 0 makes a crowd.
- `style` are factors on what the body would have (`head`, `eyes`, `hands`, `feet`) and `plain` for a simpler face:
  the dial from a natural person to a drawn one. Measures in `body` still hold for the body.
- A field gets into the types only when it works. Better six garments than twelve words that do nothing.
- As long as `version` is 0 the format may change without migration.
- Planned fields (gloves, vest, glasses, beard, pattern) get the answer "not there yet, leave it out", not "unknown".
- The package takes the parsed object, so it needs no YAML parser.

## 7. Check

`checkPerson(given, { judge })` answers a person's errors, or the warnings of one without any; `judge(model)` adds
what is far from the people the model knows. A `Problem` has the shape of formhouse's (message, severity, kind, path,
field), so hosts treat both alike.

**Mistakes agents make, each with its own message:**

| Written | Message |
| --- | --- |
| `color: #d9a07e` without quotes (YAML reads a comment, the value is `null`) | `skin.color is empty: in YAML a # starts a comment, write it in quotes, "#d9a07e"` |
| `height: 168` | `body.height is 168 m: measures are in metres, write 1.68` |
| `leg`, `ponytails`, `tshirt` | the nearest known name |
| `color: navy` | `write a color as "#rrggbb"` (one way to write a colour, and a message that says how) |
| waist 0.55 at 2.05 m | a warning: far from the people the model knows, with the nearest value it does know |
| `height: 1.2` | a warning: the model knows adults only |

## 8. Core

### Solver

`p` are 20 bone modes and 40 body modes, standard normal. `q` is where it starts from: where the build stands (0 for
the average person), plus for mode `i` `0.6 · normal(chance(seed, 'body', i))` with a seed, a named die each. Each
step, until nothing changes:

```
m = measure(p);  J = ∂m/∂p
p ← q + Jᵀ (J Jᵀ + S)⁻¹ (wanted − m + J (p − q))        S diagonal: (1e-6 m)² for what is given
```

So a given measure is met, a seed changes everything but the measures, and a build is where the search begins: first
tried as wishes on eleven girths and lengths, which made women and men too much alike, since a tape around a bust and
one around a broad ribcage read the same. The Jacobian of a girth is
exact and short, since a girth is a sum of edge lengths. Never clamp: say how far from the average it is, and warn.

**Measures.** Each is defined once in the data script, on the final reduced mesh, as an ordered loop of points on
edges: chest at its widest, underbust below, waist at the navel, hip at its widest, thigh and upper arm **across the
bone** (a horizontal cut hits both legs, and the arms hang at 45°), neck. Their length is that of the hull, as a tape
measures. Lengths: height without soles, arm along the bones, inseam from crotch to floor, shoulders as outer breadth.
A field without such a definition and a test doesn't go into the format.

**Face.** Solved after the body with 40 `face_*` and 3 `eyes_*` modes, body fixed. A field is a signed distance of
landmarks (GNM has 68, for the head's order), scaled so that 1 is one deviation among the model's faces. Fields hang
together (a wide jaw, a wide face): the same solver settles that.

### Skin, eyes, colours

Vertex colours from the groups: lips, blush, ears a little redder, sclera, iris with a dark rim, pupil. Freckles need
more points than there are and come with a texture later. **three.js takes vertex colours as linear:** a part holds
sRGB bytes, `figureObject` turns them into linear floats through a table.

### Garments

From the body, never from files, so they fit every body. **A kind of garment is a function from its fields to
`Piece[]`, and one builder turns pieces into meshes** (section 2b says why). A piece is plain data: skin that is cut
out and pushed out (`cut`), free cloth that hangs from a place on the body (`hang`), or a small solid on a joint such
as a button (`solid`). Where on a body is said as a limb, `along` from 0 to 1 down it and `around` from 0 to 1 from the
front to the person's left, so the same piece fits every body.

1. The data script gives each skin vertex its limb, `along` and `around`, from weights and bones.
2. A garment is the skin where a condition on these holds. Triangles at the border are cut at the exact value; new
   points get mixed positions and weights, again the four largest, sum 255.
3. Pushed out along smoothed normals by what is worn below, kind and `fit`, then smoothed so that cloth spans hollows
   (armpits, under the belly) instead of clinging. Hems get a rim.
4. **What a closed, tight layer hides is removed**, skin and lower garments. **Nothing is removed** under skirts, open
   jackets and wide hems: one looks in.
5. **Free cloth is made separately** (a reviewer's point: it can't come from offsets). A skirt is rings around both
   legs from the hip down. Following the nearer thigh tears it in a stride, and averaging both lets the knee through,
   so it has skinning joints of its own: one for each direction around the hips, turned in every pose as the leg that
   is furthest out that way. That is the tent over both legs, a function of the pose alone, and still no simulation.
6. Shoes are a last around the foot vertices with a sole. **All rest positions, vertices and joints, go up by
   `soleHeight`.**

### Hair

Locks, not strands, and as with clothes a style is a function that yields data: a `Lock` is a guide curve from the
scalp with a width along it, swept to a flat tapered surface with a gradient; a closed cap under the locks keeps the
scalp from showing. Roots are bound to the scalp, so hair fits every head; long hair also follows neck and chest.
Brows and lashes are made the same way and take over the face shapes of the skin they stand on.

### The files

`body.bin` and the packed figure start with 4 bytes magic (`FFBD` body, `FFIG` figure), a
version, the length of a JSON header, the header (names, ids, table of blocks) and the blocks. Little-endian.
Positions `int16` in steps of 0.05 mm, weights rounded so that they sum to 255. The body is gzipped; a packed figure
is not, so a stage reads it without decompression (`internals.md`, "The pack"). Reading checks magic, version, lengths
and ranges and says what is wrong. A fixed format is what the promise of equal bytes needs (a reviewer's point).

## 9. Acting

Without three.js, so it can be tested as numbers. An actor takes orders with times (`go`, `turn`, `look`, `sit`,
`stand`, `feel`, gestures, `say`, as calls or as data) and answers the pose at any second, in any order. Orders that
mean the same as a host's animals have are named the same (`gait`, `feel(name, value, span)`, `sit({ at, until })`),
so a film reads alike for a fox and a person. `go` goes to where a moving target is at the second it is told, as
animals do.

**Two passes, so that two people can look at each other** (a reviewer found that they would recurse forever). First
the plan: ways, seats, hip height, `headAt`. It depends on `go`, `turn` and `sit` only. Then the body, which may ask
the plans of others but never their pose.

**Layers, in this order** (the first draft had posture after the legs, which would have pulled planted feet off the
floor):

1. the way, and what hips, spine and arms do on it; its phase follows the distance, not the time;
2. posture of manner and feeling, breath, shifting weight;
3. footsteps, hips lowered until both legs reach, legs by two-bone IK, ankles along the ground;
4. look: chest, neck, head, eyes, each to its limit;
5. reach: arms by IK; 6. face: feeling, blinks, then single shapes over both.

**Walking.** Steps left and right in turn along the way, on `ground`. A foot on the floor stays exactly there, the
swinging one follows an arc. Speed follows the leg (`1.25 · sqrt(inseam / 0.8)` m/s for a walk), gaits scale it; soft
start and stop; `via` points rounded; knees point where hips and foot point; turning on the spot takes steps.

The six gaits, for a leg of 0.8 m (steps grow with the leg, speeds with its root):

| Gait | m/s | metres a step | steps a minute | both feet in the air |
| --- | --- | --- | --- | --- |
| `stroll` | 0.88 | 0.62 | 84 | no |
| `walk` | 1.25 | 0.70 | 107 | no |
| `hurry` | 1.69 | 0.80 | 127 | no |
| `jog` | 3.0 | 1.16 | 156 | yes |
| `run` | 4.75 | 1.59 | 180 | yes |
| `sprint` | 7.0 | 2.08 | 202 | yes |

A runner's step is `0.79 · inseam · (speed / walking speed)^0.69`: fitted to what people do, by usual figures and not
by a data set (about 160 steps a minute at a jog, 180 at a run, a little over 200 at a sprint), and compared with the
six paces of github.com/andrewtdiz/anime-pilot (`models/gaits.ts`, MIT), measured there from an anime figure: 162
steps a minute at 3 m/s, 190 at 5.7, 205 at 7. Its thigh and knee angles (a knee bent to about 100 degrees and a thigh
lifted to 64 at a sprint) were looked at too; ours bends the knee farther, as sprinters do. No number was taken over
from it.

**Clips, when they come,** are fitted to GNM's skeleton once, by the data script: turns relative to each rest pose
after aligning the bones' directions (the A-pose is not the source's pose), root motion taken out and kept as speed,
hip height scaled by leg length. Without fingers, 30 clips of 2 s are about 0.3 MB (computed). They replace layer 1
and leave the legs to the walker.

A gesture is data as well (seconds, joints, turns), so a program can yield one later.

**What hangs from a hand swings without a memory.** A pendulum that is computed frame by frame needs the frame before. Here
its angle at a second is the sum of the pushes the hand gave it in the three seconds before, each died away by its age, and
the hand's places at those seconds come from the same pose function (`docs/internals.md`, "Things in a hand").

**Conflicts are errors where the order is given**, in words: walking and sitting at once, sitting 2 m from the seat.

## 10. three.js

- One `SkinnedMesh` per part on one `Skeleton` of 88 **flat** bones: all hang directly on the group, `applyPose`
  writes `D_d` and `pos` of section 4 into them. `joint()` hands out separate objects that follow `W`, for things in a
  hand or on a head.
- `frustumCulled = false`: a walking person leaves the sphere of its rest pose.
- Face shapes: only parts whose amounts changed; `rest + Σ amount · delta` on the vertices that move, normals of
  their triangles anew.
- `MeshStandardMaterial` with vertex colours. No textures at first, so no UVs and no seams.
- `toon`: `MeshToonMaterial` with a patch for one step over all lamps together and a colour of its own for the shade, and a
  second mesh a part for the ink, its back faces pushed out along the normals (`docs/internals.md`, "Toon").
- Later, `far`: about 7,500 vertices, 64 bones, a third of the shapes, for people in the distance and for faceted
  shading that shows.

## 11. In a host

What a host with files, an editor and a film stage does to take people in:

1. **In a film:** the film names a person's file. The server builds, packs and caches the figure, the stage unpacks
   it and has `person(name, options)` beside its animals: `createActor` + `figureObject`. What an actor may look at or
   go to also takes another actor's `headAt`; an animal has to be able to look at a person too.
2. **Motion data**, once there are clips: once per film, only if there is a person.
3. **A file type** `.person.yaml`: text on the left, the person turning on the right, the last good one stays; a
   picture tool for agents with front, side, back and face.
4. **A skill and docs** for agents: `personGuide()` is the format in the size of a skill's reference; one example
   film.

Sitting on a house's sofa needs the stage to show the house; until then a seat is written by hand.

## 12. What comes next

`status.md` has the order. The marks to reach:

- **Body and face:** `woman` and `man` clearly apart; the pack, with a hash that is equal in every engine; no hole,
  NaN or flipped triangle for 1,000 random valid people.
- **Hair and clothes:** no skin or lower layer shows through for ten bodies (1.50 to 2.00 m, slim to heavy) in every
  motion and the hard poses, counted by casting rays from outside, and looked at. Skirts that fall.
- **Acting:** a planned foot moves less than 1 mm, no leg is stretched, two people look at each other, `go` to a
  moving animal works, every conflict has its message. Then **0.1.0** on npm.
- **In a host:** an agent that has only the skill makes a film with two people and an animal from one sentence, and
  it is good to watch.
- **Programs,** after the test with three models: `.wear.ts`, `.hair.ts`, casts (section 2b).

**Later:** dresses, coats, beards, glasses, hats, bags; textures and patterns; mouth shapes from sound; things in
hands; children; people in houses; crowds; GLB export.

## 13. Risks

| Risk | Sign | Answer |
| --- | --- | --- |
| People look like dolls, or don't fit a host's animals | pictures beside them | `style`, faceted shading, a coarser mesh |
| Clothes break in bends, above all skirts, open jackets, sitting | the hard poses | fewer kinds, tighter limits on joints; no cloth simulation |
| Films take too long on one core | seconds per picture | 12,500 vertices, `far`, plain material, face only when it changes |
| GNM Body is a preview, the next version changes people | – | model id in the figure, pinned checksum, `body.bin` in the package |
| Adults only | a warning under 1.45 m | children later, with measures of their own |
| Clips aren't what their pages say | look inside first | motion by code for the few that matter |

## 14. Licences

- GNM: Apache 2.0. `NOTICE` names Google, the version, and that the data was changed; the licence text goes into the
  package.
- Quaternius, if its clips are taken: CC0; named with checksums and the licence file from the download anyway.
- CMU's motion capture data, if any is taken: its own terms (free, also in sold products; no reselling of the data;
  thanks asked for), read at the source first and named with the thanks it asks for.
- **Never:** MetaHuman data or anything made from it, Mixamo clips, SMPL (non-commercial). No person after a photo or
  a named real person.
