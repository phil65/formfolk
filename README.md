# formfolk

People as data: a small text becomes a 3D person that walks, looks and smiles. The same text always grows the same
person. For three.js; written so that agents can make people and tell them what to do.

![Six people grown from the files in examples/](docs/pictures/people.png)

Try it: https://phil65.github.io/formfolk/ (the text on the left, the person on the right, sliders and a chat that
write the text).

A trial (`version: 0`): the format and the API may still change.

## A person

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

Every field may be left out: `{}` is the average person, `{ seed: 7 }` is somebody. A body is given by measures in
metres, and the rest of it is the most likely body that has them. [docs/format.md](docs/format.md) has every field.

## Use

```sh
bun add formfolk three
```

```ts
import { buildFigure, checkPerson, readModel, readPerson } from 'formfolk'
import { createActor } from 'formfolk/act'
import { figureObject } from 'formfolk/three'
import { parse } from 'yaml'

// What is wrong with it, and what to write instead: made to be read by an agent.
const given = parse(text)
const problems = checkPerson(given)
const anna = readPerson(given) // throws when there are errors

// The body all people grow from (2.5 MB), read once: the package has it as `formfolk/body.bin`
// (node_modules/formfolk/data/body.bin), serve it with your page. `formfolk/body-coarse.bin` (1.1 MB) is the same
// with fewer vertices: for faceted shading and people far away.
const model = await readModel(new Uint8Array(await (await fetch('/body.bin')).arrayBuffer()))

// Somebody with `look: puppet` needs no body file: needsModel(person) is false, and buildFigure(person) builds them.

const figure = buildFigure(anna, model) // about 0.2 s: skin, eyes, clothes, hair, joints, face shapes
const body = figureObject(figure)
scene.add(body.object)

// Orders in seconds. Where somebody is at a second depends on the orders only, not on the frames before.
const actor = createActor(figure)
const there = actor.go({ at: 0, to: [2, 0, 3] }) // answers the second they arrive
actor.feel('happy', 0.8, { at: there })
actor.gesture('wave', { at: there })
// Up to half a metre behind or beside them they step without turning; `turn: false` does so however far it is.
actor.go({ at: there + 3, to: [1.2, 0, 1.8], turn: false })

renderer.setAnimationLoop((ms) => {
  body.applyPose(actor.poseAt(ms / 1000))
  renderer.render(scene, camera)
})
```

`formfolk` and `formfolk/act` need no three.js and no browser: a server can build and check people, and hand a
stage the finished figure as bytes (`packFigure`, `unpackFigure`: about 1 MB a person). `checkFigure` says what is
wrong with a figure that was built another way.

## What is there

- **Body:** measures (height, waist, chest, hip, …), `build`, a seed; face fields; `style` from realistic towards simple
  bodies with large heads and eyes.
- **Clothes:** shirt, sweater, jacket, trousers, skirt, shoes, boots, sandals, with cuts, necks and lengths.
- **Hair and looks:** nine hair styles, brows, lashes, skin, lips, eyes.
- **Puppets** (experimental): `look: puppet` in a person's text makes a simple round figure with a large head
  ([picture](docs/pictures/puppet-people.png)). The same calls build, pack, draw and move it, without the body file.
- **Your own kind of people** (experimental): `look: blocks.figure.ts` names a small program that draws them from the same
  text, and they act like all others. Your app runs the program in its sandbox and hands formfolk what it makes;
  [docs/figures.md](docs/figures.md) tells an agent how to write one. Two are in `examples/figures/`: people of blocks
  ([picture](docs/pictures/figures-blocks.png)) and stick people ([picture](docs/pictures/figures-sticks.png)).
- **Acting:** six gaits from a stroll to a sprint, step back and aside, turn, sit, look, feel, gestures, point, reach, speak; idle life by
  manner. `ordersGuide()` lists the orders for an agent, with their fields.

What is weak and what comes next: [docs/status.md](docs/status.md).

## More

- [docs/format.md](docs/format.md): a person, field by field
- [docs/figures.md](docs/figures.md): people drawn by a program of your own
- [docs/design.md](docs/design.md): why it is built this way, and what was measured
- [docs/internals.md](docs/internals.md): how the code works, for whoever adds clothes, hair or acting
- [docs/pictures/](docs/pictures/README.md): sheets of people, clothes, hair and motion

## Licence

MIT. The body comes from Google's GNM Body 4.0 (Apache 2.0), see [NOTICE](NOTICE).
