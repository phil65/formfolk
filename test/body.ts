// The body model for the tests, read once.
import { resolve } from 'node:path'
import { readModel } from '../src/model'

export const bodyBytes = new Uint8Array(await Bun.file(resolve(import.meta.dir, '../data/body.bin')).arrayBuffer())
export const model = await readModel(bodyBytes)
