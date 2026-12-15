import { marked } from 'marked'
import { decodeText } from './text'
import type { ParsedDocument } from './types'
import { finalizeSection, relativeLevels } from './util'

function splitFrontMatter(source: string): { body: string; fields: Record<string, string> } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source)
  if (!match) return { body: source, fields: {} }
  const fields: Record<string, string> = {}
  for (const line of match[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z_-]+):\s*(.+?)\s*$/.exec(line)
    if (kv) fields[kv[1].toLowerCase()] = kv[2].replace(/^(['"])(.*)\1$/, '$2')
  }
  return { body: source.slice(match[0].length), fields }
}

export function parseMarkdown(bytes: Uint8Array): ParsedDocument {
  const { body, fields } = splitFrontMatter(decodeText(bytes))
  const rendered = marked.parse(body, { async: false, gfm: true }) as string
  const { html, toc } = finalizeSection(rendered, 0)
  const firstHeading = toc.find((t) => t.level === 1)?.title

  return {
    format: 'md',
    meta: { title: fields.title ?? firstHeading, author: fields.author },
    sections: [{ index: 0, html }],
    toc: relativeLevels(toc),
    notices: [],
    dispose() {}
  }
}
