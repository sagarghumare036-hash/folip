import type { ParsedDocument } from './types'
import { escapeHtml, finalizeSection } from './util'

/** UTF-8 (with or without BOM), UTF-16 with BOM, and Windows-1252 as the fallback for legacy files. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '')
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Old plain-text books wrap every line at ~70 columns; their paragraphs are the blank-line-separated blocks. */
function looksHardWrapped(lines: string[]): boolean {
  if (lines.length < 3) return false
  const body = lines.slice(0, -1)
  return body.every((l) => l.length >= 30 && l.length <= 110)
}

export function parseText(bytes: Uint8Array): ParsedDocument {
  const text = decodeText(bytes).replace(/\r\n?/g, '\n')
  const blocks = text
    .split(/\n[ \t]*\n+/)
    .map((b) => b.trim())
    .filter(Boolean)

  const html = blocks
    .map((block) => {
      const lines = block.split('\n').map((l) => l.trim())
      return looksHardWrapped(lines)
        ? `<p>${escapeHtml(lines.join(' '))}</p>`
        : `<p>${lines.map(escapeHtml).join('<br>')}</p>`
    })
    .join('\n')

  const { html: clean } = finalizeSection(html, 0)
  return { format: 'txt', meta: {}, sections: [{ index: 0, html: clean }], toc: [], notices: [], dispose() {} }
}
