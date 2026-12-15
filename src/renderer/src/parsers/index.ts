import type { BookFormat } from '@shared/types'
import { parseDocx } from './docx'
import { parseEpub } from './epub'
import { parseMarkdown } from './markdown'
import { parsePdf } from './pdf'
import { parseText } from './text'
import type { ParsedDocument, Progress } from './types'
import { estimatePages } from './util'

export type { DocSection, ParsedDocument, TocEntry } from './types'

/** One entry point for every format. Add a format here (and to FORMAT_BY_EXTENSION) and the rest of the app follows. */
export async function parseDocument(format: BookFormat, bytes: Uint8Array, onProgress?: Progress): Promise<ParsedDocument> {
  let doc: ParsedDocument
  switch (format) {
    case 'pdf': {
      // Loaded on demand: pdf.js is the heaviest dependency and most sessions never need it.
      const { loadPdfjs } = await import('./pdfjs-loader')
      const { pdfjs, assets } = loadPdfjs()
      doc = await parsePdf(bytes, pdfjs, onProgress, assets)
      break
    }
    case 'epub':
      doc = await parseEpub(bytes, onProgress)
      break
    case 'docx':
      doc = await parseDocx(bytes)
      break
    case 'md':
      doc = parseMarkdown(bytes)
      break
    case 'txt':
      doc = parseText(bytes)
      break
  }
  doc.meta.pageCount ??= estimatePages(doc.sections)
  return doc
}
