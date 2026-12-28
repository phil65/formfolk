// Fewer triangles for one piece of the body, called by data.py: `bun scripts/simplify.ts <folder>`.
// The folder has job.json ({ target, error, attributes, weight }) and v.bin, t.bin, lock.bin, attr.bin; the answer is
// out.bin (indices).
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MeshoptSimplifier } from 'meshoptimizer'

const folder = process.argv[2]
if (!folder) {
  console.error('bun scripts/simplify.ts <folder>   (scripts/data.py calls this)')
  process.exit(2)
}
const bytes = (name: string): ArrayBuffer => {
  const file = readFileSync(join(folder, name))
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer
}
const job: { target: number; error: number; attributes: number; weight: number } = JSON.parse(
  readFileSync(join(folder, 'job.json'), 'utf8'),
)
await MeshoptSimplifier.ready
const [indices, error] = MeshoptSimplifier.simplifyWithAttributes(
  new Uint32Array(bytes('t.bin')),
  new Float32Array(bytes('v.bin')),
  3,
  new Float32Array(bytes('attr.bin')),
  job.attributes,
  Array.from({ length: job.attributes }, () => job.weight),
  new Uint8Array(bytes('lock.bin')),
  job.target * 3,
  job.error,
  [],
)
writeFileSync(join(folder, 'out.bin'), Buffer.from(indices.buffer, indices.byteOffset, indices.byteLength))
console.log(JSON.stringify({ triangles: indices.length / 3, error }))
