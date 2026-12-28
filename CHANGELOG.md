# Changelog

## [Unreleased]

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
