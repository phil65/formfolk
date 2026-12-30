# Pictures

Made with `scripts/shot.ts` (no screen needed) from `data/body.bin`: first the body, then clothes, hair and looks, and
motion. The pictures down to `details.png` were made before there were clothes and hair, so the people in them are bare and bald: the same commands now give those people the usual short
crop, brows and lashes. Each line is the command that made the picture, after `bun scripts/shot.ts` and without `--out`.

| Picture | Shows | Command |
| --- | --- | --- |
| `one-person.png` | one person from six sides | `'{seed: 3, body: {build: woman, height: 1.72, waist: 0.72}, skin: {color: "#c68e62", blush: 0.5}, face: {eyes: {color: "#5b7f95"}}}' --mood smile --view front,three-quarter,side,back,bust,face` |
| `bodies.png` | the bodies of design §3: measures, builds, seeds | nine people with `body` as in the labels, `--view front,side --across --label` |
| `builds.png` | `{}`, `build: man` and `build: woman`, bare and in shirt and trousers | `'{wear: []}' '{body: {build: man}, wear: []}' '{body: {build: woman}, wear: []}'` and the three with `wear: [{kind: shirt}, {kind: trousers}]`, `--view front,side --across --label --width 300 --height 560` |
| `builds-seeds.png` | four seeds of each build: men stay men, women women | `'{seed: 1, body: {build: man}}'` … `'{seed: 4, body: {build: woman}}' --view three-quarter --across --label --width 260 --height 520` |
| `people.png` | six of the people in `examples/`, dressed (the README's picture) | `examples/anna.person.yaml … bruno, carla, mei, pip, walter --view three-quarter --mood smile --across --label --width 300 --height 520` |
| `people-by-seed.png` | six seeds: other faces and bodies | `'{seed: 1}' … '{seed: 6, body: {build: man}}' --view face,face-three-quarter,front --across --label` |
| `faces-by-fields.png` | the average face and three made with fields at 2 | fields as in the labels, `--view face,face-three-quarter,face-side --pose a --across --label` |
| `moods.png` | seven faces from `MOODS` | `'{body: {build: woman}}' --mood smile --mood laugh --mood angry --mood sad --mood surprised --mood asleep --mood disgusted --view face,face-three-quarter --across --label` |
| `poses.png` | the six poses of `POSES` | `'{body: {build: woman}}' --pose stand --pose arms-up --pose squat --pose sit --pose stride --pose twist --view front,side,back --across --label` |
| `style.png` | natural beside two drawn styles | `style` as in the labels, `--mood smile --view front,bust,face-three-quarter --across --label` |
| `style-range.png` | where `style` holds: eyes 0.8 to 2, head 0.8 and 1.8, hands and feet | `style` as in the labels, `--view front,face --across --label` |
| `smooth-flat.png` | smooth beside flat shading | `'{body: {build: man}, seed: 4}' --shading smooth --shading flat --mood smile --view front,bust,hand --across --label` |
| `colours.png` | skin, eyes, lips and blush | colours as in the labels, `--mood smile --view face,face-three-quarter --across --label` |
| `body-fine.png`, `body-coarse.png` | two dressed people from `body.bin` and from `body-coarse.bin`, smooth and flat | `examples/anna.person.yaml examples/walter.person.yaml --view three-quarter,bust,face --shading smooth --shading flat --mood smile --body fine --across --label --width 300 --height 420` (and `--body coarse`) |
| `far-from-the-model.png` | bodies the judge warns about, and one it lets pass | `body` as in the labels, `--view front,side --across --label` |
| `details.png` | hand, feet (GNM has no toes), the back and the top of the head | `'{body: {build: woman}}' --view hand,feet,face-back,face-above --pose a` |
| `hair-styles.png` | the nine styles from five sides | `'{name: bald, body: {build: woman}, hair: {style: bald, color: "#6b4226"}}'` and the same with `buzz`, `crop`, `side`, `bob`, `long`, `bun`, `ponytail`, `curls`, `--view face,face-three-quarter,face-side,face-back,face-above --width 250 --height 250 --across --label` |
| `hair-lengths.png` | every style at `length` 0 (thin, dark, parted right) and 1 (full, fair, parted in the middle) on a man | for each style `'{name: buzz 0, seed: 4, body: {build: man}, hair: {style: buzz, length: 0, volume: 0.2, color: "#2a2018", part: right}}'` and `'{name: buzz 1, seed: 4, body: {build: man}, hair: {style: buzz, length: 1, volume: 1, color: "#c9a25a", part: middle}}'`, `--view face-three-quarter,face-side,face-back --width 200 --height 200 --across --label` |
| `hair-heads.png` | `buzz`, `side`, `long`, `curls` on a head of 1.5, a wide face and a long one | for each style `'{seed: 7, style: {head: 1.5, eyes: 1.5}, hair: {style: buzz, color: "#a8482a"}}'`, `'{face: {shape: {width: 3}, jaw: {width: 2}}, hair: {style: buzz}}'`, `'{face: {shape: {length: 3, width: -2}}, hair: {style: buzz}}'` with names as in the labels, `--view face,face-side,face-back --width 200 --height 200 --across --label` |
| `hair-people.png` | the eight natural people of `examples/` | `examples/{anna,bruno,carla,gus,mei,pip,stranger,walter}.person.yaml --view face,face-three-quarter,face-side,face-back,bust --width 250 --height 250 --across --label` |
| `hair-poses.png` | long hair and a ponytail with the trunk twisted and sitting | `examples/mei.person.yaml '{name: long 1, body: {build: woman}, hair: {style: long, length: 1, volume: 0.8}}' '{name: ponytail 0.8, body: {build: man}, hair: {style: ponytail, length: 0.8}}' --pose twist --pose sit --view front,side,back,three-quarter --width 300 --height 420 --across --label` |
| `hair-flat.png` | hair, brows and faces in flat shading | `examples/anna.person.yaml examples/carla.person.yaml examples/mei.person.yaml examples/pip.person.yaml examples/walter.person.yaml --shading flat --mood smile --view face,face-side,bust --width 260 --height 260 --across --label` |
| `looks-moods.png` | brows and lashes in four moods | `examples/anna.person.yaml examples/walter.person.yaml examples/pip.person.yaml --mood calm --mood smile --mood surprised --mood asleep --view face,face-three-quarter --width 260 --height 260 --across --label` |
| `looks-faces.png` | skin, blush, lips, eyes and brows at bust distance and near | six people: `skin.color` `#f0d5c0` (blush 0, then 1 with `mouth.color` `#b03a4a`), `#c68e62`, `#8a5a3a`, `#4a2f22` (blush 1, brows `thick: 2`), and a drawn one (`style: {head: 1.4, eyes: 1.6, plain: 0.6}`, brows `thick: -2`); eyes `#5b7f95`, `#4f7a3a`, `#3a2416`, `#2a1a10`, `#3f8fc0`; `--mood smile --view bust,face --width 300 --height 300 --across --label` |

What to look for: in `style-range.png` eyes of 2 blow the face up, and a head of 1.8 sits on the shoulders without a
neck; in `smooth-flat.png` flat shading only shows from near, because the triangles are small; in `body-coarse.png` it
shows from afar, and the smooth columns say what the coarse body costs (edges of clothes, creases in a face from near).

## Toon

People with `--shading toon`: flat colours, one hard step from light to shade, ink around every part.

| Picture | Shows | Command |
| --- | --- | --- |
| `toon-people.png` | two natural people | `examples/anna.person.yaml examples/walter.person.yaml --shading toon --mood smile --view front,three-quarter,back,face --width 360 --height 520` |
| `toon-puppets.png` | two puppets | `examples/anna.person.yaml examples/lotte.person.yaml --look puppet --shading toon --view front,three-quarter,back,face --width 360 --height 480` |
| `toon-blocks.png` | the sixteen test people as a program draws them | `bun scripts/try.ts examples/figures/blocks.figure.ts --quick --shading toon --pictures sheets`, its `blocks-people.png` |
| `toon-smooth-flat.png` | the same person smooth, flat and toon | `examples/mei.person.yaml --shading smooth --shading flat --shading toon --mood smile --view three-quarter,bust,face,hand,feet --width 360 --height 420 --label` |
| `toon-walk.png` | ink on bent limbs and a skirt: a walk and a wave | `examples/anna.person.yaml examples/carla.person.yaml --shading toon --order 'go: {to: [0, 0, 3]}' --order 'gesture: {name: wave, at: 4}' --at 0.5,0.8,1.1,1.4,4.9 --view side,three-quarter --width 260 --height 400 --label` |
| `toon-sit.png` | a skirt, an open jacket and long hair sitting | `examples/carla.person.yaml examples/walter.person.yaml examples/mei.person.yaml --across --shading toon --pose sit --view three-quarter,back --width 460 --height 460 --label` |

What to look for: hems and the front of an open jacket have a line, fingers keep theirs apart; in `toon-sit.png` short dashes
show on the back of the short skirt; from near the lips and the skin around the eyes keep soft colours.

## Pictures of acting

A row is what a person was told (`--order`, YAML, from second 0), seen at several seconds (`--at`). Orders and the
way a pose is made: `docs/internals.md`, "Acting".

| Picture | Shows | Command |
| --- | --- | --- |
| `act-walk.png` | 4 m at a walk: start, steps, stop; from the side and the front | `'{body: {build: woman}}' --order 'go: {to: [0, 0, 4]}' --at 0,0.4,0.8,1.2,1.6,2,2.4,2.8,3.2,3.7 --view side,front --across --label --width 230 --height 400` |
| `act-step.png` | one step every 0.08 s: the heel rises, the foot swings, the heel lands | `'{body: {build: woman}}' --order 'go: {to: [0, 0, 2.2]}' --at 0.9,0.98,1.06,1.14,1.22,1.3,1.38,1.46,1.54,1.62 --view side --across --label --width 230 --height 400` |
| `act-gaits.png` | the six gaits, a row each, two steps from one landing of the left foot to the next: stroll, walk, hurry, jog, run, sprint | `'{body: {build: man}, seed: 4}' --order 'go: {to: [0, 0, 5], gait: stroll}' --order 'go: {to: [0, 0, 10], gait: walk}' --order 'go: {to: [0, 0, 16], gait: hurry}' --order 'go: {to: [0, 0, 26], gait: jog}' --order 'go: {to: [0, 0, 44], gait: run}' --order 'go: {to: [0, 0, 74], gait: sprint}' --at 3.02,3.2,3.38,3.57,3.75,3.93,4.11,4.29,8.39,8.53,8.67,8.8,8.94,9.08,9.22,9.36,14.8,14.92,15.04,15.16,15.28,15.4,15.51,15.63,19.7,19.8,19.9,19.99,20.09,20.18,20.28,20.38,25.82,25.9,25.99,26.08,26.16,26.25,26.33,26.42,32.69,32.77,32.84,32.92,33,33.07,33.15,33.23 --view side --across --wrap 8 --label --width 200 --height 330` |
| `act-run.png` | the gait `run` from standing | `'{body: {build: man}, seed: 4}' --order 'go: {to: [0, 0, 16], gait: run}' --at 0,0.4,0.8,1.2,1.6,2,2.4,2.5,2.6,2.7 --view side --across --label --width 230 --height 400` |
| `act-manners.png` | the four manners standing and walking | `'{name: calm, manner: calm}' '{name: lively, manner: lively}' '{name: tired, manner: tired}' '{name: proud, manner: proud}' --order 'go: {to: [0, 0, 5]}' --at 0,1.4,1.7,2,2.3 --view side --label --width 230 --height 400` |
| `act-curve.png` | a stroll on a curve, then a turn of 180° on the spot | `'{body: {build: woman}}' --order 'go: {to: [2, 0, 2], via: [[0, 0, 1.5]], gait: stroll}' --order 'turn: 180' --at 0,1,2,3,4,5,5.6,6.2,6.8 --view above --across --label --width 230 --height 300` |
| `act-turn.png` | a turn of 180° in steps | `'{body: {build: woman}}' --order 'turn: 180' --at 0,0.4,0.8,1.2,1.6,2,2.4 --view front --across --label --width 230 --height 400` |
| `act-sit.png` | sitting down and getting up | `'{body: {build: woman}}' --order 'sit: {at: 0.5}' --order 'stand: {at: 4}' --at 0,0.9,1.3,1.8,3,4.4,4.8,5.4 --view side,front --across --label --width 230 --height 400` |
| `act-gestures.png` | wave (twice), shrug, clap (twice), pointing, nod, stop | `'{body: {build: man}, seed: 4}' --order 'gesture: {name: wave, at: 0}' --order 'gesture: {name: shrug, at: 3}' --order 'gesture: {name: clap, at: 5}' --order 'point: {to: [-1.5, 1.2, 2], at: 8}' --order 'gesture: {name: nod, at: 11}' --order 'gesture: {name: stop, at: 13}' --at 0.9,1.3,3.7,5.5,5.7,8.9,11.4,14 --view front --across --label --width 230 --height 400` |
| `act-hands.png` | the shapes of a hand: open, wide, relaxed, fist, grip, point, peace, thumb-up | `'{body: {build: woman}}' --pose arms-up --hand open --hand wide --hand relaxed --hand fist --hand grip --hand point --hand peace --hand thumb-up --view hand,hand-side --across --label --width 200 --height 200` |
| `shot-grid.png` | a pose compared with a picture: the picture alone, and the squat with it laid over, under the same squares | `'{body: {build: woman}}' --pose squat --view picture,side --under stand-side.png --grid 6 --width 300 --height 480 --label` (`stand-side.png`: the same person with `--pose stand --view side`) |
| `act-take.png` | a bag in the left hand from the start, a mug taken, carried and put down | `'{body: {build: woman}}' --order 'take: {thing: bag, hand: left, carry: hanging, thick: 0.02}' --order 'take: {thing: cup, from: [-0.38, 0.86, 0.38], thick: 0.02, facing: -20, at: 0.2}' --order 'go: {to: [0, 0, 3], at: 1.7}' --order 'put: {thing: cup, to: [-0.36, 0.86, 3.38], at: 5.4}' --thing 'bag: [{size: [0.02, 0.02, 0.12]}, {size: [0.015, 0.1, 0.015], at: [0, -0.045, 0.06]}, {size: [0.015, 0.1, 0.015], at: [0, -0.045, -0.06]}, {size: [0.12, 0.25, 0.3], at: [0, -0.215, 0]}]' --thing 'cup: [{size: [0.02, 0.09, 0.02]}, {size: [0.02, 0.02, 0.05], at: [0, 0.045, 0.025]}, {size: [0.02, 0.02, 0.05], at: [0, -0.045, 0.025]}, {size: [0.075, 0.11, 0.075], at: [0, 0, 0.08]}]' --block '{size: [0.6, 0.8, 0.5], at: [-0.62, 0.4, 0.55]}' --block '{size: [0.6, 0.8, 0.5], at: [-0.62, 0.4, 3.55]}' --at 0,0.6,1.1,1.4,2.7,5.9,6.2,7 --view side,front --across --label --width 190 --height 310` |
| `act-swing.png` | a bag that swings with a walk and comes to rest after the stop at 4.2 s | `'{body: {build: woman}}' --order 'take: {thing: bag, hand: left, carry: hanging, thick: 0.02}' --order 'go: {to: [0, 0, 3], at: 0.2}' --thing 'bag: [{size: [0.02, 0.02, 0.12]}, {size: [0.015, 0.1, 0.015], at: [0, -0.045, 0.06]}, {size: [0.015, 0.1, 0.015], at: [0, -0.045, -0.06]}, {size: [0.12, 0.25, 0.3], at: [0, -0.215, 0]}]' --at 0,1.1,1.8,2.1,2.4,2.9,3.4,3.7,3.9,4.1,4.4,4.8,6 --view side,front --across --label --width 190 --height 310` |
| `act-look.png` | a look to the side: the eyes are there first, the head follows | `'{body: {build: woman}}' --order 'look: [1.2, 1.5, 3]' --at 0,0.15,0.3,0.6,1.5 --view bust --across --label --width 260 --height 300` |
| `act-look-behind.png` | a look at something behind: eyes, head and chest, the feet stay | `'{body: {build: woman}}' --order 'look: {to: [-2, 1.2, -1.5], at: 0}' --at 0,0.3,0.7,1.2,2.5 --view front --across --label --width 230 --height 400` |
| `act-feel.png` | the ten feelings, each for two seconds: happy, laughing, sad, angry, afraid, surprised, disgusted, tired, thinking, asleep | `'{body: {build: woman}}' --order 'feel: {name: happy, at: 0, until: 2}' --order 'feel: {name: laughing, at: 3, until: 5}' … (every 3 s) --at 1.7,4.7,7.7,10.7,13.7,16.7,19.7,22.7,25.7,28.7 --view bust,side --across --label --width 230 --height 300` |
| `act-say.png` | the mouth for "Good morning! How are you?" | `'{body: {build: woman}}' --order 'say: "Good morning! How are you?"' --at 0.05,0.3,0.4,0.6,0.9,1.25,1.45,1.65,1.9,2.2,2.7 --view face --across --label --width 210 --height 230` |
| `act-idle.png` | two seeds only standing: glances, blinks, small moves of the head | `'{name: "seed 1", seed: 1}' '{name: "seed 2", seed: 2}' --order 'look: null' --at 0,2,4,6,8,10 --view bust --label --width 230 --height 260` |

What to look for: in `act-step.png` the planted foot stays where it is while the other passes; in `act-run.png` the
arms are held too far forward; in `act-turn.png` one foot opens and the other follows, twice, and no leg crosses the other.

## Clothes

The pictures above are older than the clothes: their commands now give people in the usual shirt, trousers and shoes
(`wear: []` for none). These show what `src/wear` builds, on the people of `examples/` with their hair.

| Picture | Shows | Command |
| --- | --- | --- |
| `wear-people.png` | the eight natural people of `examples/` dressed | `examples/{anna,bruno,carla,gus,mei,pip,stranger,walter}.person.yaml --across --label --view front,three-quarter,back --width 300 --height 480` |
| `wear-sit.png`, `wear-squat.png`, `wear-stride.png`, `wear-arms-up.png`, `wear-twist.png` | the same people in the hard poses | `examples/{anna,bruno,carla,gus,mei,pip,stranger,walter}.person.yaml --across --pose sit --view three-quarter,back --width 300 --height 400`, and so for each pose |
| `wear-walk.png` | a long and a short skirt in a walk, as stills from the side and from behind | `examples/carla.person.yaml examples/mei.person.yaml --order 'go: {to: [0, 0, 3]}' --at 0.2,0.5,0.8,1.1,1.4 --view side,back --width 260 --height 420` |
| `wear-sit-down.png` | a long skirt and an open jacket sitting down and getting up | `examples/carla.person.yaml examples/walter.person.yaml --order 'sit: {at: 0.2}' --order 'stand: {at: 2.5}' --at 0.5,0.8,1.1,1.6,2.7,3.0 --view side,back --width 250 --height 400` |
| `wear-cuts.png` | fit, sleeves, lengths, flare, shaft; tucked and hanging shirts; jackets open and closed | eight people with `wear` only (below), `--across --view front,side,back --width 300 --height 480` |
| `wear-necks.png` | crew, v, collar, roll, a closed jacket over a collar, an open one over a v | six people with `wear` only (below), `--across --view bust --width 400 --height 400` |
| `wear-feet.png` | shoes, a thick sole, boots short and long, sandals, flared trousers over boots | six people with `wear` only (below), `--across --view feet --width 400 --height 400` |

The people of `wear-cuts.png`, each as `'{wear: […]}'`, from left to right:

1. `{kind: shirt, fit: 0, sleeves: 0, length: 0.2, color: "#c8553d"}, {kind: trousers, length: 0.25, color: "#77783c"}, {kind: sandals}`
2. `{kind: trousers, fit: 0, color: "#2f3e55"}, {kind: shirt, fit: 1, sleeves: 0.5, length: 1, color: "#e9e5dc"}, {kind: shoes}`
3. `{kind: sweater, fit: 1, length: 0.8, color: "#4f6b4a"}, {kind: trousers, fit: 1, flare: 1, color: "#3a3d42"}, {kind: shoes}`
4. `{kind: shirt, neck: collar, sleeves: 1, color: "#f4f2ec"}, {kind: jacket, open: true, length: 1, color: "#6b6558"}, {kind: trousers, color: "#3a3d42"}, {kind: shoes}`
5. `{kind: jacket, length: 0.5, fit: 0, color: "#7a2e35"}, {kind: skirt, length: 0.3, flare: 0, color: "#1c1c1c"}, {kind: shoes, soleHeight: 0.05}`
6. `{kind: shirt, neck: v, color: "#e8c547"}, {kind: skirt, length: 0.6, flare: 1, color: "#2f7f7b"}, {kind: sandals}`
7. `{kind: sweater, neck: roll, color: "#3b6ea5"}, {kind: skirt, length: 1, flare: 0.5, color: "#7a2e35"}, {kind: boots, shaft: 1}`
8. `{kind: shirt, neck: v, sleeves: 1, fit: 0.5, color: "#efe6d0"}, {kind: trousers, length: 0.6, color: "#4a6584"}, {kind: boots, shaft: 0.5}`

Of `wear-necks.png`:

1. `{kind: shirt, neck: crew, color: "#c8553d"}`
2. `{kind: shirt, neck: v, color: "#e8c547"}`
3. `{kind: shirt, neck: collar, sleeves: 1, color: "#f4f2ec"}`
4. `{kind: sweater, neck: roll, color: "#3b6ea5"}`
5. `{kind: shirt, neck: collar, sleeves: 1, color: "#f4f2ec"}, {kind: jacket, color: "#3a3d42"}`
6. `{kind: sweater, neck: v, color: "#4f6b4a"}, {kind: jacket, open: true, color: "#8b8778"}`

Of `wear-feet.png`:

1. `{kind: trousers}, {kind: shoes, color: "#e8e4da", soleColor: "#c0392b"}`
2. `{kind: trousers, length: 0.6}, {kind: shoes, soleHeight: 0.05, color: "#c0392b"}`
3. `{kind: trousers, length: 0.6}, {kind: boots, shaft: 0.2}`
4. `{kind: skirt, length: 0.4}, {kind: boots, shaft: 1, color: "#1c1c1c"}`
5. `{kind: trousers, length: 0.6}, {kind: sandals}`
6. `{kind: trousers, flare: 0.6}, {kind: boots}`

What to look for: in `wear-walk.png` a skirt is one tent over both legs, in front over the leg in front and behind
over the heel behind, with corners at the sides of its hem in a wide step; in `wear-sit-down.png` the long skirt is sat
upon and the jacket's tail hangs behind the seat; in `wear-squat.png` the long skirt stays above the floor. Collars
are lumpy from near.

In the hair sheets, look at the hairline (forehead, temples, around the ears, nape), at the crown from above, and at
where hanging hair meets ears and shoulders. Known weak spots: `curls` are short curved locks, not ringlets; a thin short `bob`
shows its single locks beside the face; over the shoulder blades, where the locks of `long` crowd together, small dark
edges show. In `hair-poses.png`, twist, long hair winds from the head to the back in one piece, without a shoulder in it.

## Puppets

The same people as puppets (`src/puppet`, an experiment). `--look` draws everybody so, whatever `look` their text has; a person
whose text says `look: puppet`, as `examples/lotte.person.yaml` does, is drawn as one without it.

| Picture | Shows | Command |
| --- | --- | --- |
| `puppet-people.png` | the eight natural people of `examples/` | `examples/{anna,bruno,carla,gus,mei,pip,stranger,walter}.person.yaml --look puppet --across --label --view front,three-quarter,side --width 250 --height 370` |
| `puppet-moods.png` | the moods | `examples/pip.person.yaml --look puppet --mood calm … --mood disgusted --across --label --view face,face-three-quarter --width 240 --height 240` |
| `puppet-walk.png` | a walk as stills, in short trousers and in a long skirt | `examples/pip.person.yaml examples/carla.person.yaml --look puppet --order 'go: {to: [0, 0, 3]}' --at 0.2,0.5,0.8,1.1,1.4,1.7 --view side,three-quarter --width 250 --height 360` |
| `puppet-act.png` | sitting down on a chair of 0.45 m, legs hanging, glad, speaking, getting up, waving | `examples/anna.person.yaml --look puppet --across --label --order 'sit: {at: 0, height: 0.45}' --seat 0.45 --order 'feel: {name: happy, value: 0.6, at: 1}' --order 'say: {text: "Good morning, how are you?", at: 2}' --order 'stand: {at: 4}' --order 'gesture: {name: wave, at: 6}' --at 0.7,1.9,2.1,2.3,2.8,4.6,6.9 --view three-quarter,side --width 250 --height 340` |
| `puppet-children.png` | a man of 1.82 m beside puppets of 1.25 m and 1.05 m: small ones read as children | `'{look: puppet, body: {build: man, height: 1.82}, hair: {style: crop}}' '{look: puppet, body: {height: 1.25}, hair: {style: bob}}' '{look: puppet, body: {height: 1.05}, style: {head: 1.25}, hair: {style: bun}}' --across --view front --width 300 --height 640` |

## People drawn by programs

The sixteen test people (`TEST_PEOPLE`) as the programs of `examples/figures/` draw them, with the usual options.

| Picture | Shows | Command |
| --- | --- | --- |
| `figures-blocks.png` | people of blocks | `bun scripts/try.ts examples/figures/blocks.figure.ts --quick --pictures sheets`, its `blocks-people.png` |
| `figures-sticks.png` | stick people | `bun scripts/try.ts examples/figures/sticks.figure.ts --quick --pictures sheets`, its `sticks-people.png` |
| `clips-trial.png` | four clips of Booca All Sports (booca.org, CC BY 4.0) on a formfolk figure, `../ideas.md`, "Clips" | not by `shot.ts` alone: `examples/anna.person.yaml` in the poses of `../evidence/clip-retarget.ts` |
