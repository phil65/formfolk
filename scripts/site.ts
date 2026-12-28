// The test page as static files in site/: `bun scripts/site.ts`, with `--serve [port]` it also serves them.
import { cp, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

const root = join(import.meta.dir, '..')
const out = join(root, 'site')

async function build(): Promise<void> {
  await rm(out, { recursive: true, force: true })
  await mkdir(out, { recursive: true })
  const made = await Bun.build({
    entrypoints: [join(root, 'demo/main.ts')],
    outdir: out,
    target: 'browser',
    format: 'esm',
    minify: true,
    sourcemap: 'linked',
    // The chat comes from a CDN through the page's import map: its Markdown renderer is WebAssembly.
    external: ['acp-web/ui', '@pierre/words', '@pierre/words/html'],
  })
  if (!made.success) throw new AggregateError(made.logs, 'the page did not build')
  await cp(join(root, 'demo/index.html'), join(out, 'index.html'))
  await cp(join(root, 'demo/style.css'), join(out, 'style.css'))
  for (const name of ['body.bin', 'body-coarse.bin']) {
    const body = Bun.file(join(root, 'data', name))
    if (await body.exists()) await Bun.write(join(out, name), body)
  }
  await Bun.write(join(out, '.nojekyll'), '')
}

await build()
console.log('site/ built')

const at = process.argv.indexOf('--serve')
if (at >= 0) {
  const port = Number(process.argv[at + 1]) || 4310
  Bun.serve({
    port,
    hostname: '127.0.0.1',
    async fetch(request) {
      const path = new URL(request.url).pathname
      const file = Bun.file(join(out, path.endsWith('/') ? `${path}index.html` : path))
      return (await file.exists()) ? new Response(file) : new Response('not found', { status: 404 })
    },
  })
  console.log(`http://127.0.0.1:${port}/`)
}
