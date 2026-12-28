# Changelog

## [Unreleased]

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
