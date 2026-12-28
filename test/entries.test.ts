import { expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import pkg from '../package.json'

const root = resolve(import.meta.dir, '..')
const transpiler = new Bun.Transpiler({ loader: 'ts' })

/** What a module loads at run time, and all that it loads (types are left out). */
function loadedBy(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen
  seen.add(file)
  for (const { path } of transpiler.scanImports(readFileSync(file, 'utf8'))) {
    if (path.startsWith('.')) loadedBy(resolve(file, '..', path.replace(/\.js$/, '.ts')), seen)
    else seen.add(path)
  }
  return seen
}
const ENTRIES = ['.', './act', './three'] as const
const sourceOf = (entry: (typeof ENTRIES)[number]) =>
  resolve(root, pkg.exports[entry].import.replace('./dist/', 'src/').replace(/\.js$/, '.ts'))
const foreign = (entry: (typeof ENTRIES)[number]) => [...loadedBy(sourceOf(entry))].filter((path) => !existsSync(path))

test('every entry has its source, and the body is in the package', () => {
  for (const entry of ENTRIES) expect(existsSync(sourceOf(entry)), entry).toBe(true)
  for (const body of ['body.bin', 'body-coarse.bin'] as const) {
    expect(existsSync(resolve(root, pkg.exports[`./${body}`]))).toBe(true)
    expect(pkg.files).toContain(`data/${body}`)
  }
})

// A server, a worker or a command line grows and checks people with these: no three.js, nothing else either.
for (const entry of ['.', './act'] as const) {
  test(`${entry} loads nothing but formfolk`, () => {
    expect(foreign(entry)).toEqual([])
    const files = [...loadedBy(sourceOf(entry))].map((path) => relative(root, path))
    expect(files.filter((path) => path.startsWith('src/three/'))).toEqual([])
  })
}

test('./three loads three.js and nothing else', () => {
  expect(foreign('./three').filter((path) => !/^three(\/|$)/.test(path))).toEqual([])
  expect(foreign('./three')).toContain('three')
})

test('only src/three knows three.js', () => {
  const sources = [...new Bun.Glob('src/**/*.ts').scanSync(root)]
  const with3 = sources.filter((file) =>
    transpiler.scanImports(readFileSync(resolve(root, file), 'utf8')).some(({ path }) => /^three(\/|$)/.test(path)),
  )
  expect(with3.filter((file) => !file.startsWith('src/three/'))).toEqual([])
  expect(with3.length).toBeGreaterThan(0)
})

test('the package has no runtime dependencies', () => {
  expect('dependencies' in pkg).toBe(false)
  expect(Object.keys(pkg.peerDependencies)).toEqual(['three'])
})
