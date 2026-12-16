import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
const result = await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  write: false,
  minify: true,
})
const script = result.outputFiles[0].text.replaceAll('</script', '<\\/script')
const css = (await readFile('src/ui/style.css', 'utf8')) + (await readFile('src/ui/explore.css', 'utf8'))
const license = await readFile('node_modules/three/LICENSE', 'utf8')
await writeFile(
  'index.html',
  `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>潮汐之后 · 阶段 1</title><style>${css}</style></head>
<body><canvas></canvas><main></main><dialog></dialog><!--${license}--><script>
try { ${script} } catch(error) {
 document.querySelector('main').textContent='启动失败，请使用支持 WebGL 2 的 Chrome 或 Edge 并启用图形加速。'+error.message;
 console.error(error)
}
</script></body></html>`,
)
console.log('Generated offline index.html')
