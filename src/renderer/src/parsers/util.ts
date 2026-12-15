import { sanitizeHtml } from '@/lib/sanitize'
import type { DocSection, TocEntry } from './types'

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

export function parseFragment(html: string): HTMLTemplateElement {
  const template = document.createElement('template')
  template.innerHTML = html
  return template
}

/** Parse XML and fail loudly: an EPUB or DOCX with a broken package file should say so. */
export function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new Error('The file contains malformed XML')
  return doc
}

/** Namespace-agnostic descendant lookup (`dc:title`, `opf:item` and bare `title` all match "title"). */
export function elementsNamed(root: Document | Element, localName: string): Element[] {
  return Array.from(root.getElementsByTagNameNS('*', localName))
}

export function childrenNamed(el: Element, localName: string): Element[] {
  return Array.from(el.children).filter((c) => c.localName === localName)
}

/** Ids are per-document in the source but sections share one page, so scope them to the section. */
export function prefixIds(root: ParentNode, section: number): void {
  root.querySelectorAll('[id]').forEach((el) => {
    el.id = `s${section}-${el.id}`
  })
}

export function headingToc(root: ParentNode, section: number): TocEntry[] {
  const entries: TocEntry[] = []
  root.querySelectorAll('h1, h2, h3, h4').forEach((heading, i) => {
    const title = (heading.textContent ?? '').replace(/\s+/g, ' ').trim()
    if (!title) return
    if (!heading.id) heading.id = `s${section}-h${i}`
    entries.push({ id: heading.id, title, level: Number(heading.tagName[1]), section, anchor: heading.id })
  })
  return entries
}

/** Shift heading levels so the shallowest becomes 0. */
export function relativeLevels(entries: TocEntry[]): TocEntry[] {
  if (!entries.length) return entries
  const min = Math.min(...entries.map((e) => e.level))
  return entries.map((e) => ({ ...e, level: e.level - min }))
}

/** Sanitise, drop images that can't load offline, scope ids, and collect headings, for one section. */
export function finalizeSection(dirty: string, index: number): { html: string; toc: TocEntry[] } {
  const template = parseFragment(sanitizeHtml(dirty))
  template.content.querySelectorAll('img').forEach((img) => {
    if (/^(?:data|blob):/.test(img.getAttribute('src') ?? '')) return
    const alt = img.getAttribute('alt')?.trim()
    if (alt) img.replaceWith(`[${alt}]`)
    else img.remove()
  })
  prefixIds(template.content, index)
  const toc = headingToc(template.content, index)
  return { html: template.innerHTML, toc }
}

export function wordCount(html: string): number {
  return html.replace(/<[^>]*>/g, ' ').match(/\S+/g)?.length ?? 0
}

/** A "page" is about 250 words. */
export function estimatePages(sections: DocSection[]): number {
  const words = sections.reduce((sum, s) => sum + wordCount(s.html), 0)
  return Math.max(1, Math.round(words / 250))
}
