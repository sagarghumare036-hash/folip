import JSZip from 'jszip'
import mammoth from 'mammoth/mammoth.browser'
import type { DocMeta, ParsedDocument } from './types'
import { elementsNamed, finalizeSection, parseXml, relativeLevels, toArrayBuffer } from './util'

async function readCoreProperties(bytes: Uint8Array): Promise<DocMeta> {
  try {
    const zip = await JSZip.loadAsync(bytes)
    const xml = await zip.file('docProps/core.xml')?.async('string')
    if (!xml) return {}
    const core = parseXml(xml)
    const text = (name: string) => elementsNamed(core, name)[0]?.textContent?.trim() || undefined
    return { title: text('title'), author: text('creator'), language: text('language') }
  } catch {
    return {}
  }
}

export async function parseDocx(bytes: Uint8Array): Promise<ParsedDocument> {
  const [converted, meta] = await Promise.all([
    mammoth.convertToHtml(
      { arrayBuffer: toArrayBuffer(bytes) },
      { styleMap: ["p[style-name='Title'] => h1.title:fresh", "p[style-name='Subtitle'] => h2.subtitle:fresh"] }
    ),
    readCoreProperties(bytes)
  ])
  const { html, toc } = finalizeSection(converted.value, 0)
  return {
    format: 'docx',
    meta: { ...meta, title: meta.title ?? toc[0]?.title },
    sections: [{ index: 0, html }],
    toc: relativeLevels(toc),
    notices: [],
    dispose() {}
  }
}
