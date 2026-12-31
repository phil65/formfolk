#!/usr/bin/env bun
/**
 * Writes what the guides show, then the guides: src/person/examples.ts from examples/*.person.yaml and docs/format.md,
 * src/program/shown.ts from the types and a small program, and docs/figures.md.
 */
import { resolve } from 'node:path'
import { exampleFiles, examplesFile, shownFile, wearShownFile } from '../test/format'

const root = resolve(import.meta.dir, '..')
await Bun.write(`${root}/src/person/examples.ts`, examplesFile(await exampleFiles(root)))
await Bun.write(`${root}/src/program/shown.ts`, await shownFile(root))
await Bun.write(`${root}/src/wear/shown.ts`, await wearShownFile(root))
// Only now: the guides show what was just written.
const { personGuide } = await import('../src/person/guide')
await Bun.write(`${root}/docs/format.md`, personGuide())
const { figureGuide } = await import('../src/program/guide')
await Bun.write(`${root}/docs/figures.md`, figureGuide())
const { wearGuide } = await import('../src/wear/guide')
await Bun.write(`${root}/docs/wear.md`, wearGuide())
