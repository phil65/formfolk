# Changelog

## [Unreleased]

- `build: woman` and `build: man` differ at a glance: a build is now a place among the model's people (bust, waist and
  hips, or a flat chest and broad shoulders) from where the measures move the body, no longer a wish on girths. People
  with a build come out differently than in 0.1.0; `{}` is the same. A tall woman or a short man keeps the legs and
  arms of that height, and the model's warnings count from the build.

## [0.1.0] - 2026-12-28

The first version, a trial: the format (`version: 0`) and the API may change.

- A person as text: `checkPerson`, `readPerson`, `PERSON_SCHEMA`, `personGuide()`, eight examples.
- `buildFigure(person, model)`: a body from Google's GNM by measures, build and seed, with face, skin, eyes, clothes
  (shirt, sweater, jacket, trousers, skirt, shoes, boots, sandals), hair (nine styles), brows and lashes.
- `formfolk/act`: `createActor(figure)` with `go`, `turn`, `look`, `sit`, `stand`, `feel`, `gesture`, `point`, `reach`,
  `pose` and `say`; orders as data with `tell`.
- `formfolk/three`: `figureObject(figure)` for three.js.
