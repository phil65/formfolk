# AGENTS.md

People as data: a person is a small text (`Person`), the same text always grows the same 3D figure, and a few orders make it
walk, look and smile. This file is for working **on** formfolk. The design and what was measured: `docs/design.md` (its
sections are named below as "design §8").

## Commands

```bash
bun install
bun test                      # all tests; one file: bun test test/check.test.ts
bun run typecheck             # bun check
bun run lint                  # warnings fail
bun run fmt                   # single quotes, no semicolons, 120 columns
bun run build                 # dist/ with types (bun build --dts)
bun run site                  # the test page into site/ (GitHub Pages); bun run dev serves it
uv run scripts/data.py        # data/body.bin again from Google's GNM files (see the script's head); --coarse: body-coarse.bin
```

## Layout

- `src/person/`: the format (`types.ts`), its fields and what may be in them (`shapes.ts`: one table for the check, the
  JSON Schema and `docs/format.md`), what is wrong with a text (`check.ts`), what applies where it says nothing (`USUAL`,
  `usual.ts`), named dice. `bun scripts/format.ts` writes `examples.ts` and `docs/format.md` again (and `src/program/shown.ts` and `docs/figures.md`);
  tests fail when they are stale.
- `src/model/`: `data/body.bin` read (`readModel`), bodies solved from measures, faces from fields, what the model says
  about a person (`judge`).
- `src/figure/`: a person grown to a `Figure` (skin, eyes, teeth, hair, clothes), and packed.
- `src/draft/`: a figure as plain data (forms, no vertices), its check and the builder that makes a `Figure` of it. `tools.ts`
  is for who writes a look in here: pure functions only.
- `src/program/`: people drawn by a program that a host runs (`look: blocks.figure.ts`): what it hears of a person, the route to a
  figure, trying it out, the guide for its writer. `examples/figures/` has such programs; they load nothing but types.
- `src/puppet/`: puppets as such data, simple round people without a body file (an experiment, design §2b). `look: puppet`
  in a text leads there from `buildFigure`; `notes.ts` is what `checkPerson` says about such a person.
- `src/act/`: orders (`go`, `look`, `feel`, …) to a `Pose` at a second. Entry `formfolk/act`.
- `src/three/`: a figure as three.js objects. Entry `formfolk/three`.
- `demo/`: the test page (text on the left, the person on the right, a chat through acp-web).
- `scripts/data.py`: makes `data/body.bin` (and `src/model/names.ts`, `data/posed.json`); the only place that reads
  GNM's files. `scripts/simplify.ts` reduces the mesh for it.
- `scripts/shot.ts`: pictures of people without a screen, for looking at what you built:
  `bun scripts/shot.ts '{body: {build: woman}}' --view front,side,face --pose squat --mood smile --out sheet.png`.
- `scripts/try.ts`: tries a figure program out on the test people and makes five sheets of it:
  `bun scripts/try.ts examples/figures/blocks.figure.ts --pictures <folder>`.
- `docs/internals.md`: how a person grows, what is in `body.bin`, and how clothes or hair add a `Part`.
- `src/index.ts` and the `index.ts` of each folder are the public API, name by name.

## Rules

- Bun does everything: install, tests, lint, format, type check, the package build, the test page and scripts. No Node-only
  scripts, no `tsc`. The one exception is `scripts/data.py` (Python through uv), which reads GNM's numpy files.

- `src/person`, `src/model`, `src/figure`, `src/draft`, `src/program` and `src/act` never import three.js and touch no page; the library reads no files
  (the host hands in bytes). No runtime dependencies, three.js is an optional peer. No `==` pins.
- Metres, seconds, degrees in the API, y up, `facing: 0` looks along +z, positive turns to +x. Quaternions `[x, y, z, w]`.
  `left` and `right` are the person's own.
- Same text, same package: same figure. No `Math.random`; chance comes from named dice (`src/person/dice.ts`).
- `version: 0` or none means trial: the format may change without a migration.
- Errors and warnings are read by agents: say what is wrong **and what to write instead**. A planned field answers
  "not there yet, leave it out", not "unknown".
- A field gets into the types only when it works.
- English first. Relative imports in `src` end in `.js`. Comments are plain sentences and only where they say something
  the code doesn't. Short modules, small functions.
- Never: MetaHuman data, Mixamo clips, SMPL, the likeness of a real person. Licences: `NOTICE`, design §14.
- GUI and browser tests run off screen (headless), never in a window on somebody's desktop.
- User-visible changes get a line under `[Unreleased]` in `CHANGELOG.md`.

## Releases

The version is in `package.json`. A pushed tag `vX.Y.Z` publishes to npm through Trusted Publishing (the `release` job in
`.github/workflows/ci.yml`) and makes a GitHub release.
