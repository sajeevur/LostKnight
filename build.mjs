import { build, context } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const serve = process.argv.includes('--serve')

const inlineHtml = {
  name: 'inline-html',
  setup(b) {
    b.onEnd(async (result) => {
      if (result.errors.length) return
      const text = (ext) => result.outputFiles.find((f) => f.path.endsWith(ext)).text
      const template = await readFile('src/index.html', 'utf8')
      const html = template
        .replace('/*STYLE*/', () => text('.css'))
        .replace('/*SCRIPT*/', () => text('.js').replaceAll('</script', '<\\/script'))
      await mkdir('dist', { recursive: true })
      await writeFile('dist/index.html', html)
    })
  },
}

const options = {
  entryPoints: ['src/main.ts'],
  bundle: true,
  write: false,
  outdir: 'dist',
  format: 'esm',
  target: 'es2022',
  minify: !serve,
  legalComments: 'inline',
  loader: { '.woff': 'dataurl' },
  define: { DEV: String(serve || process.argv.includes('--dev')) },
  plugins: [inlineHtml],
}

if (serve) {
  const ctx = await context(options)
  await ctx.watch()
  const { port } = await ctx.serve({ servedir: 'dist', port: 5173 })
  console.log(`http://localhost:${port}`)
} else {
  await build(options)
}
