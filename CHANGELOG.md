# Changelog

## [Unreleased]

- `formfolk/body-coarse.bin`: the body with 8,000 instead of 20,000 vertices, for faceted shading and people far
  away. `readModel` reads it like `body.bin`; a dressed person has about half the vertices.

- `packFigure(figure)` and `unpackFigure(bytes)`: a figure as bytes, for a server that builds and a stage that draws.
  `packShapes` delivers the face shapes once for many people, `{ face: false }` leaves them out; `gzip` and `gunzip`.

## [0.1.0] - 2026-12-28

The first version, a trial: the format (`version: 0`) and the API may change.

- A person as text: `checkPerson`, `readPerson`, `PERSON_SCHEMA`, `personGuide()`, eight examples.
- `buildFigure(person, model)`: a body from Google's GNM by measures, build and seed, with face, skin, eyes, clothes
  (shirt, sweater, jacket, trousers, skirt, shoes, boots, sandals), hair (nine styles), brows and lashes.
- `formfolk/act`: `createActor(figure)` with `go`, `turn`, `look`, `sit`, `stand`, `feel`, `gesture`, `point`, `reach`,
  `pose` and `say`; orders as data with `tell`.
- `formfolk/three`: `figureObject(figure)` for three.js.
