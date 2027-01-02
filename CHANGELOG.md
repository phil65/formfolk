# Changelog

## [Unreleased]

## [0.14.0] - 2027-01-02

- New built-in garments: `dress` (bodice with sleeves and neckline, optional waist `belt` with buckle, and flared or
  pleated skirt in one garment) and `coat` (open or closed long coat down to calf/ankle with lapels, buttons and
  proper lower-tail draping below the knees in `sit`, `stride` and `squat`; `Skeleton.skinning` adds 20 free-cloth
  joints instead of 16). Both also work on `look: puppet`.
- Pleats and smooth flare on hanging skirts and dresses: `pleats` (0 to 1) on `skirt` and `dress` in `Person`, and
  `Ring.pleats` (`{ count, depth, sharp }`) + `Ring.spread` on `Piece` for crisp or soft radial pleats with subtle
  fold shading and smooth hip-to-hem flare without bottom kick-out on heavy builds.
- New necklines: `scoop`, `square` and `boat` beside `crew`, `v`, `collar` and `roll`. Round necks no longer stand off
  at the nape on heavy people, and collars are smoother and overlap cleanly.
- Custom `.wear.ts` garment programs (`{ kind: custom, from: cape.wear.ts, color, fit, values }`): zero-dep contract
  (`WearProgram`, `HeardBody`, `WearOptions`, `WearProblem`, `Dressed`) with `heardBodyOf`, `checkPieces`,
  `runWearProgram`, `tryWearProgram`, `wearProgramsOf`, `wearGuide()` (`docs/wear.md`), `buildFigure(person, model, { wear })`,
  `scripts/try-wear.ts`, and three standalone examples in `examples/wear/` (`cape.wear.ts`, `pleated-dress.wear.ts`,
  `kimono.wear.ts`).
- Reusable modular garment component builders in `src/wear/components.ts` (`NECK_SPECS`, `collarPiece`, `lapelPiece`,
  `skirtRings`, `tailRings`, `waistbandPieces`, `buttonPieces`).
- An order with a number that is none (`NaN`, a place with a hole, a `blend` of "slow") is refused with what to write instead,
  by `tell` and by an actor's own methods, before anything of it is kept. Until now the pose came out as `NaN`. `{ pose: {} }`
  is refused, too: `{ pose: null }` or `"none"` lets go.
- The type `Order` has `rise` and `fall` of `face`, which `tell` hears now, and `{ pose: null }`.
- A speech needs a `speed` above 0, and `gap` of `go` is 0 or more. `sit` with `until` answers when they stand again, also if
  something else is told for later.
- A garment's `ease` also takes `height` and `around`, and without any of them widens all of the limb. Two of `along`, `level`
  and `height` at once are refused: until now one of them was lost. A `disc` needs an `out` of 1 mm, a `box` lies `out` over
  the skin.
- `unpackFigure` refuses a figure whose cloth, joints or face shapes were broken on the way, instead of drawing `NaN`.
- `FigureObject.dispose` frees the shapes it made, and leaves those of meshes that a host hung on the figure.
- The JSON Schema of a person refuses `open` on a shirt, a `shaft` on low shoes and more than 40 `values`, as the check does.
- On the test page a person that does not grow or an order that is refused leaves what there is as it is.

## [0.13.0] - 2026-12-30

- A hand that takes something from a shelf or a high table, or puts it there, goes up first and ahead then, and leaves the other
  way round. Until now it went through the edge of the board.
- The test page has things to take (a cup, a glass, a jar, a rod, a mug by its handle, a bag) from a table, a low table, a shelf
  or the floor, a view of the hand that the camera follows, and a slower clock.
- Shoulders go along with the arms, however an arm is moved: up and back as it is raised, more so to the side than forward,
  and a hanging arm lets the shoulder down by about 2 cm. The curves were measured with pins in the bones of twelve people
  (Ludewig et al. 2009, J Bone Joint Surg Am 91:378). Hands still get to their places, and `aims` point where they did.
  `makeGesture` gives turns without that; an actor adds it.
- The gesture `stop` holds the elbow lower, so the wrist is bent less; it is fine for puppets with short arms now, too.
- Shirts and sweaters with the necks `crew`, `v` and `collar` have no slit along the top of the shoulders any more.
- `checkMotion` has a new finding, `wrist`: a hand bent or turned against its forearm farther than a wrist and a forearm go (70°
  up or down, 30° to a side, 90° of turn either way). Its message says which way, how far and when, and names an `elbow`
  for the gesture's `reach` when another one is enough. Its `unit` is `°`, a new one beside `cm` and `s`. It also speaks of a cup
  taken from high over the head, and of a bag that is lifted off or put on something high.
- Who takes something or puts it down at a usual place no longer bends the wrist farther than it goes. To a thing carried `upright` the hand comes at a
  slant, fingers down to a table and up to a shelf; the thing stays upright and stands where it did. For the handle of a thing
  carried `hanging` the elbow goes out and up as far as it has to. Nothing new to write in the orders.
- The thumb goes round what somebody holds: around a cup or anything else thicker than about 3 cm it lies on the side opposite the
  fingers and no longer stands up along it. It opens on that side as the hand comes and as it lets go. Something thick lies a little
  farther out in the hand (1 cm at 7 cm, 2 cm at 9 cm). Rods and handles are held as before, and so are things in the hands of puppets.

## [0.12.0] - 2026-12-29

- What hangs from a hand swings: a bag taken with `carry: 'hanging'` goes forward and back with a walk, out in a turn, and
  hangs still about two seconds after a stop. It hangs down from a hand that waves or points, too; until now it turned with
  the hand. `thingAt` and `placeThing` have it in their answer, for any second in any order.
- Six gaits instead of four, and people can really run: `stroll`, `walk`, `hurry`, `jog`, `run`, `sprint`. **`run` is faster
  now**, about 4.7 m/s instead of 2.7 for a leg of 0.8 m; what was called `run` is `jog`, at 3 m/s. `sprint` is about 7 m/s
  and needs some 20 m to get up to its speed and stop again; on a shorter way it gets as fast as it can.
- Nobody runs slower than about 1.5 m/s: with such a `speed`, or `seconds` that come to it, `jog`, `run` and `sprint` are
  walked.
- Runners lean into a bend, and without a `speed` or `seconds` they are slower where a way bends tightly.
- `seconds` that a gait can not keep name the slowest gait that can, when there is one.

## [0.11.0] - 2026-12-29

- A third way to draw a figure: `figureObject(figure, { shading: 'toon' })` paints every part in flat colours with one hard
  step from light to shade, whose colour is its own (rosy on skin, towards blue-violet on cloth and hair), and draws an ink
  line around it. `ink` is the width of the line in pixels, 2 without it and 0 for none. It works for natural people,
  puppets and figures drawn by programs; `scripts/shot.ts` and `scripts/try.ts` take `--shading toon`, and the test page has
  a choice of three.

## [0.10.0] - 2026-12-29

- People take things of the host's and put them down: `take('cup', { at, from })`, `put('cup', { at, to })`, also as orders
  for `tell`. The body bends as far as it has to, the fingers close round the thing, and it is carried `upright` or `hanging`.
  `thingAt(name, t)` says where it is at any second, `placeThing` (`formfolk/three`) puts an object there.
- Hands have a thumb that closes: a fist has it over the folded fingers (a runner's fists left it out), and pointing
  folds it away. Four more shapes, `wide`, `grip`, `peace` and `thumb-up`, beside `open`, `relaxed`, `fist` and `point`
  (`HAND_SHAPES`). A hand may also be given finger by finger, in a gesture's `hands` or with `shapeHand(figure, pose,
  side, shape)`: `{ index: 0, thumb: 1, pinky: { bend: [1, 1, 0], spread: 0.5 } }` closes each joint from 0 to 1 and leans
  a finger away from the middle one.
- A key of a gesture says how the way to the next key is travelled, `ease`: `smooth` (as before, and without one),
  `linear`, `in` (slow, then fast: a blow), `out` (fast, then slow: a landing), `hold`, `past` (a tenth beyond the key
  and back) and `wind` (a tenth back before it sets off); `EASES` has the names. Hands that clap meet and part at speed.
- A key of a gesture may say where a hand is: `reach: { right: { at: [-0.2, 0.17, 0.36], fingers: [0, 1, 0], palm: [0, 0,
  1] } }` puts the middle of the hand so many metres to their left, up and forward of the chest (or of another joint,
  `from`), on somebody 1.7 m tall and in proportion on everybody else, and bends the arm for it; `fingers` and `palm` say
  where they face. Until now a key could only say where each bone points.
- An agent can write a gesture: the order `{ gesture: { seconds, keys } }` and `actor.gesture(gesture, { at })` take one
  as data, `checkGesture(data)` says what is wrong with one and what to write instead, and `ordersGuide()` shows how.
- A new gesture, `stop`: a flat hand held out, the palm forward. Hands that clap have their palms to each other now.
- `checkMotion(actor, { from, until, step })` (`formfolk/act`) says what looks wrong in how somebody moves, for a host to hand
  to the agent that wrote the orders: feet that slide or are under the ground, jumps, a hand that does not get where it was
  told (and how many cm are missing), a hand in the own head or trunk, two orders for the same arm. Each finding has its
  part, its seconds, an amount and a message that says what to do. `scripts/shot.ts` prints them with `--check`.
- The sentence for `reach` and `point` without a `hand` said "with the undefined hand"; it says "with the nearer hand".

## [0.9.1] - 2026-12-29

- `look.from` may lead up or start at a root: `../styles/blocks.figure.ts` and `/styles/blocks.figure.ts` are fine now, so
  that people in many folders share one program. formfolk checks how the path is written (with `/`; no `\`, `//`, `%`,
  `:` or line break), and the host that finds the file says where it may lead.
- `describeFigure` leaves out the measures a figure has no place for: who is drawn by a program without a trunk had
  "chest 0.0 cm, waist 0.0 cm".

## [0.9.0] - 2026-12-29

- Experimental: a figure as plain data. A `Draft` has a few proportions, a head with a face, a trunk and parts made of forms
  (`rings`, `ball`, `box`, `tube`, `cloth`, `flat`, `cap`), each with what it hangs on, and no vertices. `buildDraft(draft,
  person)` makes a `Figure` of it that acts, packs and draws like any other; `checkDraft(draft)` says what is wrong with
  one, where, and what to write instead; it counts the vertices before any is made (at most 50,000). What passes gives a
  figure that passes `checkFigure`. `diceOf(person, look)` gives a look its named dice.
- The puppet is made of such data: `puppetDraft(person, dice)`. It looks the same, its bytes are others: `PUPPET` is now
  `puppet-1`.
- Drafts have a `line` through free points, boxes that taper (`top`) and that cost less (`steps`), a `base` between two
  joints, angular faces (`square`), a light in a dot of an eye (`light`), an angular trunk, and one that is not drawn.
- A skirt or a coat of a draft lies on the lap of who sits instead of standing around their legs like a hoop, and its back
  hangs over the seat: also a puppet's. `on: 'tail'` hangs only the front on the legs. A `Drape` may have `lies` for it.
- Experimental: people drawn by a program. `look: blocks.figure.ts` (or `{ from: blocks.figure.ts, values: { edge: 0.3 } }`)
  in a person's text names a file that draws people its own way; formfolk does not run it, a host does.
  `programOf(person)` says which file it is and what it is told, and `runProgram(program, person)` makes the figure, or says
  what is wrong: it hands the host's `make` the person with every field filled in (`heardOf`) and their chance
  (`rollOf`), then checks and builds the draft. `buildFigure` throws for such a person and names that way.
- For writers of such programs: `tryProgram(program, { options })` draws sixteen people (`TEST_PEOPLE`) at the usual options and
  with each option at its ends, lets each act (`rehearse`) and says what is wrong; `figureGuide()` is all an agent needs
  to write one, also as `docs/figures.md`; types for the file itself: `HeardPerson`, `FigureDice`, `OptionsOf`, `Draft`.
- Three such programs in `examples/figures/`: people of blocks, stick people, and the small one of the guide.
  `bun scripts/try.ts <file> --pictures <folder>` tries one out and makes five sheets of it.
- A field that is there and `undefined` is one that is left out, also in `hair` of a natural person: that threw.
- What `checkPerson` says of a value costs no more when the value has no end (aliases in YAML that hold each other).
- `checkDraft` says a mistake once: all numbers that are none (`NaN`) are one problem, the same mistake in many forms is
  one line with a count, and an unknown name in `moves` gets the list of those there are.
- `checkFigure(figure)` checks a built figure as data, for whoever builds figures another way than `buildFigure`: the 64
  joints in the order of `JOINTS` with parents first, joints of free cloth, parts whose arrays fit each other, a known
  material, corners and skinning joints that exist, weights that sum to 255, face shapes, measures in metres, the manner.
  A face shape an actor uses and no part moves with is a warning. `ACTED_SHAPES` in `formfolk/act` lists those 46,
  `MATERIAL_KINDS` what a part can be made of.
- Fixed: an actor for a figure without a joint (the eyes, say) wrote that joint's turn over the hips' and turned the whole
  body, without a word. `createActor` now throws for a skeleton that lacks a joint, has them in another order than
  `JOINTS` or a joint before its parent, and says which.
- Fixed: `checkPerson` threw for a color `constructor`, and named a piece of code as what was meant for such a word as a hair
  style or a garment. Tables of words are asked for their own entries only.
- The order `face` answers that nothing shows when the figure has not the shape (`tongue_out` on a puppet).
- The warning for a height below 1.45 m now names the way to a child: `look: puppet`. A puppet has the same
  proportions at any height from 1 m up and nothing warns, so a small one is a child; the guide and the docs say so.

## [0.8.0] - 2026-12-29

- Legs too short for a seat hang from it. `sit` pulled the hips down into a seat until the feet stood; now the hips are on
  the seat and the lower legs hang from the knees: a person on a bar stool, a puppet on a chair. Whose feet reach the floor
  sits as before, but with arms so short that they do not come near the thighs (a man of 1.9 m with arms of 0.5 m) the hands
  now rest beside the hips instead of in the air. A figure may say in `measures.seat` how far its
  hip joints are over what it sits on; one without it sits as before.
- Experimental: `look: puppet` in a person's text makes them a puppet, a simple round figure (large head, small body,
  plain colours), without a body file; left out, `look` is `natural`, as before. `buildFigure(person, model?)` builds both,
  and `needsModel(person)` says beforehand whether the body file is needed; a natural person without a model is an error
  that says so. A puppet acts, packs and draws like any figure. `checkPerson` warns about its fields that do not show, and
  does not ask the `judge` about it. `buildPuppet(person)` makes a puppet of anybody. New example: Lotte.

## [0.7.0] - 2026-12-28

- People step back and aside: `{ go: { to } }` to a place up to half a metre behind or beside them no longer turns them
  round, they step there and go on facing where they face. `turn: false` does so however far it is, `turn: true` turns
  also for a short way. `seconds`, `speed`, `facing` and `gap` work as ever; `via` with `turn: false` is an error, and so is a run
  that would go back or aside.
- An unknown field in `go` as data is an error that names the fields there are.
- A turn on the spot takes four steps at most (it was six for half a turn), each with more time, and ends with the feet
  where they always stand.
- Who turns to go somewhere steps out with the foot that is behind, without closing the feet and halting first. Turning
  feet are longer in the air and higher, and who looks at nothing in particular looks where they turn to first.

## [0.6.0] - 2026-12-28

- Long hair stays whole when the head or the trunk turns: it rests on the shoulders and the back, moves with them there
  and winds between them and the head, so no shoulder comes through it. Long hair and a ponytail lie on the clothes
  instead of on the skin under them, so no shirt shows through, and long hair falls behind the shoulders without wings.
  A `Maker` is handed the parts made before its own (`made`).
- Shirts, sweaters and jackets hang: from bust, belly and shoulder blades the cloth falls to the hem instead of going
  back to the body, and a tucked one comes back to the waistband. `fit` says how much: below 0.3 a top clings more and
  more, at 0 it follows the body as before. Tops render differently; in `piecesOf` their pieces have a new field `falls`.

## [0.5.0] - 2026-12-28

- `go` takes `seconds` in place of a `speed`: `{ go: { to: [0, 0, 4], seconds: 6 } }` is there after six seconds, a turn
  towards the way included, so a scene keeps its times whatever starts and stops cost. Seconds that the gait can not keep
  are an error that names the least or the most there are.

## [0.4.0] - 2026-12-28

- People start and stop like people: the weight goes over to one foot before the other one leaves, the first and the last
  steps are shorter and slower, and the trunk leans a little against it. A way takes about a second longer for it (4 m
  at a walk: 4.8 seconds instead of 3.7). Who turns round and goes back steps out with the foot that turned first.
- A walking foot rolls: the heel lands, the sole follows, the heel comes up slowly and the toes leave last, without the
  halt there was before the swing. `lift` and `off` of a run are smaller: the leg behind no longer comes up so high.
- Feet lie on the ground on a slope, standing and walking. Steps on a steep one are shorter and slower (`speed` still says
  how fast), and the body no longer jumps up from step to step, nor on stairs.
- Sitting down takes 1.65 seconds instead of 1.25 and getting up 1.5 instead of 1.15: the hips are on the seat after 1.15,
  and the back comes up without a jerk.

## [0.3.0] - 2026-12-28

- Long hair stays spread across the back instead of narrowing to a tail; its tips end more evenly. Curly hair uses
  overlapping curved locks in place of separate balls. Existing hair fields render differently.
- Full-length trousers reach the ankle and their cuffs extend over the top of shoes. Cut edges and free hems are
  smoother, including on the coarse body. These change the rendered shape of existing clothing.
- Build faces have stronger leans, and skin and eyes have rougher materials. Existing people render differently.

- People run: both feet leave the ground, the arms swing at the sides, the body leans and goes up and down with the
  steps. A turn on the spot no longer crosses the feet, hands no longer go through the thighs of somebody who sits
  down, walkers swing their arms more and land on the heel of a straighter leg, and the hips never jerk. Turns and
  runs take a little longer than before (180 degrees 2.0 s instead of 1.7). In `GAITS`, `bounce` replaces `dip` and
  `hop`; `back`, `inward` and `reach` are new.
- A speed or a turn's `seconds` below 0.05 or no number is an error that says what to write; it gave a broken pose.

## [0.2.1] - 2026-12-28

- `formfolk/package.json` can be imported: a host that caches built figures takes the version from it.

## [0.2.0] - 2026-12-28

- `build: woman` and `build: man` differ at a glance: a build is now a place among the model's people (bust, waist and
  hips, or a flat chest and broad shoulders) from where the measures move the body, no longer a wish on girths. People
  with a build come out differently than in 0.1.0; `{}` is the same. A tall woman or a short man keeps the legs and
  arms of that height, and the model's warnings count from the build.
- `formfolk/body-coarse.bin`: the body with 8,000 instead of 20,000 vertices, for faceted shading and people far
  away. `readModel` reads it like `body.bin`; a dressed person has about half the vertices.
- `packFigure(figure)` and `unpackFigure(bytes)`: a figure as bytes, for a server that builds and a stage that draws.
  `packShapes` delivers the face shapes once for many people, `{ face: false }` leaves them out; `gzip` and `gunzip`.
- Skirts and the free hems of tops fall: free cloth has joints of its own that lie over whichever leg pushes it out,
  so a skirt is one tent over both legs in a stride, is sat upon, and stays above the floor in a squat; a jacket's
  tail hangs behind somebody who sits. `Skeleton.skinning` has 16 more entries for a figure that wears such cloth
  (`drape` in an entry), and `placed` answers `spots`, the places the skinning joints turn about.
- The cut edges of cloth (sleeve ends, hems, necklines) are straighter.

## [0.1.0] - 2026-12-28

The first version, a trial: the format (`version: 0`) and the API may change.

- A person as text: `checkPerson`, `readPerson`, `PERSON_SCHEMA`, `personGuide()`, eight examples.
- `buildFigure(person, model)`: a body from Google's GNM by measures, build and seed, with face, skin, eyes, clothes
  (shirt, sweater, jacket, trousers, skirt, shoes, boots, sandals), hair (nine styles), brows and lashes.
- `formfolk/act`: `createActor(figure)` with `go`, `turn`, `look`, `sit`, `stand`, `feel`, `gesture`, `point`, `reach`,
  `pose` and `say`; orders as data with `tell`.
- `formfolk/three`: `figureObject(figure)` for three.js.
