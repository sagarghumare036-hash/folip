import type * as Pdfjs from 'pdfjs-dist'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { DocMeta, DocSection, ParsedDocument, Progress, TocEntry } from './types'
import { escapeHtml } from './util'

type PdfjsModule = typeof Pdfjs

interface Line {
  text: string
  x: number
  endX: number
  y: number
  /** Font height. */
  h: number
}

export interface Paragraph {
  text: string
  /** 0 = body text, 1 = large heading, 2 = smaller heading */
  heading: 0 | 1 | 2
}

const SENTENCE_END = /[.!?…”"’')]\s*$/

/**
 * Group pdf.js text runs into visual lines. Runs arrive in content-stream order, which follows reading order
 * (column by column), so a line is a run of items on the same baseline that keep moving right.
 */
export function extractLines(items: ReadonlyArray<unknown>): Line[] {
  const lines: Line[] = []
  let cur: Line | null = null
  for (const raw of items) {
    const it = raw as Partial<TextItem>
    if (typeof it.str !== 'string' || it.str === '' || !it.transform) continue
    const x = it.transform[4] as number
    const y = it.transform[5] as number
    const h = Math.abs(it.height || (it.transform[3] as number) || 10)
    const width = it.width ?? 0
    if (cur && Math.abs(y - cur.y) <= Math.max(1.5, cur.h * 0.35) && x >= cur.endX - cur.h * 0.5) {
      const needsSpace = x - cur.endX > cur.h * 0.12 && !/\s$/.test(cur.text) && !/^\s/.test(it.str)
      cur.text += (needsSpace ? ' ' : '') + it.str
      cur.endX = x + width
      cur.h = Math.max(cur.h, h)
    } else {
      if (cur) lines.push(cur)
      cur = { text: it.str, x, endX: x + width, y, h }
    }
  }
  if (cur) lines.push(cur)
  return lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter((l) => l.text)
}

/** The most common font height, weighted by characters: body text. */
export function bodyHeight(lines: Line[]): number {
  const weight = new Map<number, number>()
  for (const l of lines) {
    const key = Math.round(l.h * 2) / 2
    weight.set(key, (weight.get(key) ?? 0) + l.text.length)
  }
  let best = 10
  let bestWeight = -1
  for (const [h, w] of weight) if (w > bestWeight) (best = h), (bestWeight = w)
  return best
}

function joinLines(prev: string, next: string): string {
  // "inter-" + "esting" -> "interesting"
  if (/\p{L}-$/u.test(prev) && /^\p{Ll}/u.test(next)) return prev.slice(0, -1) + next
  return `${prev} ${next}`
}

/** Turn the lines of one page into paragraphs and headings using spacing, indentation and font size. */
export function buildParagraphs(lines: Line[], body: number): Paragraph[] {
  if (!lines.length) return []
  const widths = lines.map((l) => l.endX - l.x).sort((a, b) => a - b)
  const fullWidth = widths[Math.floor(widths.length * 0.9)] || 0

  type Draft = { text: string; lineCount: number; h: number }
  const drafts: Draft[] = []
  let prev: Line | null = null
  for (const line of lines) {
    let startsNew = !prev
    if (prev) {
      const gap = prev.y - line.y
      const size = Math.max(prev.h, line.h)
      const ended = SENTENCE_END.test(prev.text)
      startsNew =
        gap <= 0 || // moved up: next column
        gap > size * 1.8 || // blank space between lines
        Math.abs(line.h - prev.h) > prev.h * 0.2 || // heading <-> body
        (ended && prev.endX - prev.x < fullWidth * 0.7) || // short last line
        (ended && line.x - prev.x > size * 0.8) // first-line indent
    }
    if (startsNew) drafts.push({ text: line.text, lineCount: 1, h: line.h })
    else {
      const d = drafts[drafts.length - 1]
      d.text = joinLines(d.text, line.text)
      d.lineCount++
    }
    prev = line
  }

  return drafts.map((d): Paragraph => {
    const isHeading = d.lineCount === 1 && d.h >= body * 1.25 && d.text.length <= 140 && !/[,;]$/.test(d.text)
    return { text: d.text, heading: isHeading ? (d.h >= body * 1.6 ? 1 : 2) : 0 }
  })
}

const edgeKey = (l: Line) => l.text.replace(/\d+/g, '#').toLowerCase()

/** The highest and lowest lines on the page, wherever they sit in the content stream. */
function edgeLines(lines: Line[]): Line[] {
  if (lines.length < 2) return []
  let top = lines[0]
  let bottom = lines[0]
  for (const l of lines) {
    if (l.y > top.y) top = l
    if (l.y < bottom.y) bottom = l
  }
  return [top, bottom]
}

/** Page numbers and running headers repeat on most pages at the top or bottom edge: find and drop them. */
function repeatedEdgeKeys(pages: Line[][]): Set<string> {
  const counts = new Map<string, number>()
  for (const lines of pages) {
    for (const key of new Set(edgeLines(lines).map(edgeKey))) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const threshold = Math.max(3, Math.ceil(pages.length * 0.25))
  return new Set([...counts].filter(([, n]) => n >= threshold).map(([k]) => k))
}

type OutlineNode = { title: string; dest: string | unknown[] | null; items?: OutlineNode[] }

async function destinationToPage(proxy: PDFDocumentProxy, dest: OutlineNode['dest']): Promise<number | null> {
  try {
    const explicit = typeof dest === 'string' ? await proxy.getDestination(dest) : dest
    const target = explicit?.[0]
    if (typeof target === 'number') return target
    if (target && typeof target === 'object') return await proxy.getPageIndex(target as Parameters<PDFDocumentProxy['getPageIndex']>[0])
  } catch {
    /* a dead bookmark is not worth failing over */
  }
  return null
}

async function readOutline(proxy: PDFDocumentProxy): Promise<TocEntry[]> {
  const entries: TocEntry[] = []
  const walk = async (nodes: OutlineNode[], level: number): Promise<void> => {
    for (const node of nodes) {
      const page = node.dest ? await destinationToPage(proxy, node.dest) : null
      const title = node.title.replace(/\s+/g, ' ').trim()
      if (page !== null && title) entries.push({ id: `pdf-toc-${entries.length}`, title, level, section: page })
      if (node.items?.length) await walk(node.items, level + 1)
    }
  }
  const outline = (await proxy.getOutline().catch(() => null)) as OutlineNode[] | null
  await walk(outline ?? [], 0)
  return entries
}

/** Where pdf.js finds its fonts, CMaps and wasm decoders (see scripts/copy-pdfjs-assets.mjs). */
export interface PdfAssetUrls {
  cMapUrl?: string
  standardFontDataUrl?: string
  wasmUrl?: string
}

export async function parsePdf(
  bytes: Uint8Array,
  pdfjs: PdfjsModule,
  onProgress?: Progress,
  assets: PdfAssetUrls = {}
): Promise<ParsedDocument> {
  // pdf.js transfers the buffer to its worker, so hand it a copy.
  const task = pdfjs.getDocument({ data: bytes.slice(), cMapPacked: true, ...assets })
  let proxy: PDFDocumentProxy
  try {
    proxy = await task.promise
  } catch (err) {
    if (err instanceof Error && err.name === 'PasswordException') throw new Error("This PDF is password-protected, which isn't supported yet")
    throw err
  }

  const n = proxy.numPages
  const pageLines: Line[][] = new Array(n)
  const BATCH = 6
  for (let start = 0; start < n; start += BATCH) {
    const batch = Array.from({ length: Math.min(BATCH, n - start) }, (_, k) => start + k)
    await Promise.all(
      batch.map(async (i) => {
        const page = await proxy.getPage(i + 1)
        pageLines[i] = extractLines((await page.getTextContent()).items)
        page.cleanup()
      })
    )
    onProgress?.(Math.min(1, (start + batch.length) / n))
  }

  const dropKeys = repeatedEdgeKeys(pageLines)
  const kept = pageLines.map((lines) => {
    const edges = new Set(edgeLines(lines))
    return lines.filter((l) => !(edges.has(l) && dropKeys.has(edgeKey(l))))
  })

  const body = bodyHeight(kept.flat())
  const pages = kept.map((lines) => buildParagraphs(lines, body))
  const totalChars = kept.reduce((sum, lines) => sum + lines.reduce((s, l) => s + l.text.length, 0), 0)

  // A paragraph that runs over a page break belongs to the page it started on.
  let lastBody: Paragraph | null = null
  for (const paras of pages) {
    const head = paras[0]
    if (lastBody && head && head.heading === 0 && !SENTENCE_END.test(lastBody.text) && /^[\p{Ll}]/u.test(head.text)) {
      lastBody.text = joinLines(lastBody.text, head.text)
      paras.shift()
    }
    const tail = paras[paras.length - 1]
    lastBody = tail && tail.heading === 0 ? tail : lastBody && paras.length === 0 ? lastBody : null
  }

  const sections: DocSection[] = pages.map((paras, index) => ({
    index,
    html: paras
      .map((p) => (p.heading ? `<h${p.heading + 1}>${escapeHtml(p.text)}</h${p.heading + 1}>` : `<p>${escapeHtml(p.text)}</p>`))
      .join('\n')
  }))

  const isScanned = n > 0 && totalChars / n < 30
  const info = ((await proxy.getMetadata().catch(() => null))?.info ?? {}) as Record<string, unknown>
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
  const meta: DocMeta = { title: text(info.Title), author: text(info.Author), pageCount: n }

  return {
    format: 'pdf',
    meta,
    sections,
    toc: await readOutline(proxy),
    pdf: { proxy, numPages: n, isScanned },
    notices: isScanned ? ["This PDF has no selectable text, so it can't be reflowed. Showing the original pages."] : [],
    dispose() {
      void task.destroy()
    }
  }
}
