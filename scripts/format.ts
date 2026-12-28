#!/usr/bin/env bun
/** Writes src/person/examples.ts from examples/*.person.yaml, then docs/format.md: the format as a text for agents. */
import { resolve } from 'node:path'
import { exampleFiles, examplesFile } from '../test/format'

const root = resolve(import.meta.dir, '..')
await Bun.write(`${root}/src/person/examples.ts`, examplesFile(await exampleFiles(root)))
// Only now: the guide shows the examples that were just written.
const { personGuide } = await import('../src/person/guide')
await Bun.write(`${root}/docs/format.md`, personGuide())
