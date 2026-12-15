// pdf.js needs its standard fonts, CMaps (for CJK and other non-Latin PDFs) and wasm image decoders at runtime.
// Copy them from node_modules into the renderer's public folder so they ship inside the app, offline.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const from = join(root, 'node_modules', 'pdfjs-dist')
const to = join(root, 'src', 'renderer', 'public', 'pdfjs')

rmSync(to, { recursive: true, force: true })
mkdirSync(to, { recursive: true })
for (const dir of ['standard_fonts', 'cmaps', 'wasm']) {
  if (existsSync(join(from, dir))) cpSync(join(from, dir), join(to, dir), { recursive: true })
  else console.warn(`pdfjs-dist has no ${dir} folder; skipping`)
}
console.log('Copied pdf.js assets to src/renderer/public/pdfjs')
