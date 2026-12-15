import JSZip from 'jszip'
import { sanitizeHtml } from '@/lib/sanitize'
import type { DocSection, ParsedDocument, Progress, TocEntry } from './types'
import { childrenNamed, elementsNamed, headingToc, parseFragment, parseXml, prefixIds, relativeLevels } from './util'

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml'
}

/** Resolve `href` against the archive path of the file that contains it. */
function resolve(fromFile: string, href: string): { path: string; hash: string } {
  const url = new URL(href, `http://epub.local/${fromFile}`)
  return { path: decodeURIComponent(url.pathname.slice(1)), hash: decodeURIComponent(url.hash.slice(1)) }
}

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()

interface RawToc {
  title: string
  href: string
  level: number
}

function walkNav(list: Element, level: number, out: RawToc[]): void {
  for (const li of childrenNamed(list, 'li')) {
    const link = childrenNamed(li, 'a')[0]
    const label = link ?? childrenNamed(li, 'span')[0]
    if (link && label) out.push({ title: clean(label.textContent), href: link.getAttribute('href') ?? '', level })
    const nested = childrenNamed(li, 'ol')[0]
    if (nested) walkNav(nested, level + 1, out)
  }
}

function walkNcx(parent: Element, level: number, out: RawToc[]): void {
  for (const point of childrenNamed(parent, 'navPoint')) {
    const title = clean(elementsNamed(point, 'text')[0]?.textContent)
    const src = childrenNamed(point, 'content')[0]?.getAttribute('src') ?? ''
    out.push({ title, href: src, level })
    walkNcx(point, level + 1, out)
  }
}

export async function parseEpub(bytes: Uint8Array, onProgress?: Progress): Promise<ParsedDocument> {
  const zip = await JSZip.loadAsync(bytes)
  const readText = async (path: string): Promise<string> => {
    const file = zip.file(path)
    if (!file) throw new Error(`The EPUB is missing ${path}`)
    return file.async('string')
  }

  // 1. container.xml -> package (OPF) file
  const container = parseXml(await readText('META-INF/container.xml'))
  const opfPath = elementsNamed(container, 'rootfile')[0]?.getAttribute('full-path')
  if (!opfPath) throw new Error('This EPUB has no package file')
  const opf = parseXml(await readText(opfPath))

  // 2. metadata
  const first = (name: string) => clean(elementsNamed(opf, name)[0]?.textContent) || undefined
  const authors = elementsNamed(opf, 'creator').map((c) => clean(c.textContent)).filter(Boolean)
  const metas = elementsNamed(opf, 'meta')
  const series =
    metas.find((m) => m.getAttribute('name') === 'calibre:series')?.getAttribute('content') ??
    clean(metas.find((m) => m.getAttribute('property') === 'belongs-to-collection')?.textContent) ??
    undefined

  // 3. manifest and spine
  const manifest = new Map<string, { path: string; type: string; props: string }>()
  for (const item of elementsNamed(opf, 'item')) {
    const id = item.getAttribute('id')
    const href = item.getAttribute('href')
    if (id && href)
      manifest.set(id, {
        path: resolve(opfPath, href).path,
        type: item.getAttribute('media-type') ?? '',
        props: item.getAttribute('properties') ?? ''
      })
  }
  const spineEl = elementsNamed(opf, 'spine')[0]
  const spineItems = elementsNamed(opf, 'itemref')
    .filter((ref) => ref.getAttribute('linear') !== 'no')
    .map((ref) => manifest.get(ref.getAttribute('idref') ?? ''))
    .filter((item): item is NonNullable<typeof item> => !!item && /html/.test(item.type))
  if (!spineItems.length) throw new Error('This EPUB has no readable chapters')

  const pathToSection = new Map(spineItems.map((item, i) => [item.path, i]))

  // 4. chapters
  const blobUrls = new Map<string, string | null>()
  const blobFor = async (path: string): Promise<string | null> => {
    if (blobUrls.has(path)) return blobUrls.get(path)!
    const file = zip.file(path)
    let url: string | null = null
    if (file) {
      const data = await file.async('uint8array')
      const ext = path.split('.').pop()?.toLowerCase() ?? ''
      url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: MIME[ext] ?? 'application/octet-stream' }))
    }
    blobUrls.set(path, url)
    return url
  }

  const sections: DocSection[] = []
  for (let i = 0; i < spineItems.length; i++) {
    const chapterPath = spineItems[i].path
    const dom = new DOMParser().parseFromString(await readText(chapterPath), 'text/html')
    const body = dom.body
    body.querySelectorAll('script, style, link, meta, object, iframe, form, audio, video').forEach((e) => e.remove())

    // Cover pages wrap their image in <svg><image/></svg>; turn that into a plain <img>.
    body.querySelectorAll('svg').forEach((svg) => {
      const image = svg.querySelector('image')
      const href = image?.getAttribute('xlink:href') ?? image?.getAttribute('href')
      if (href) {
        const img = dom.createElement('img')
        img.setAttribute('src', href)
        svg.replaceWith(img)
      } else svg.remove()
    })

    for (const img of Array.from(body.querySelectorAll('img'))) {
      const src = img.getAttribute('src') ?? ''
      const url = /^data:image\//.test(src) ? src : await blobFor(resolve(chapterPath, src).path)
      if (url) {
        img.setAttribute('src', url)
        img.removeAttribute('srcset')
        img.removeAttribute('width')
        img.removeAttribute('height')
      } else img.remove()
    }

    for (const a of Array.from(body.querySelectorAll('a'))) {
      const href = a.getAttribute('href')
      if (!href) continue
      if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
        if (!/^(https?|mailto):/i.test(href)) a.removeAttribute('href')
        continue
      }
      const target = href.startsWith('#') ? { path: chapterPath, hash: decodeURIComponent(href.slice(1)) } : resolve(chapterPath, href)
      const section = pathToSection.get(target.path)
      if (section === undefined) {
        a.removeAttribute('href')
        continue
      }
      a.setAttribute('href', '#')
      a.setAttribute('data-section', String(section))
      if (target.hash) a.setAttribute('data-anchor', `s${section}-${target.hash}`)
    }

    prefixIds(body, i)
    sections.push({ index: i, html: sanitizeHtml(body.innerHTML) })
    onProgress?.((i + 1) / spineItems.length)
  }

  // 5. table of contents: EPUB 3 nav document, else the NCX, else the first heading of each chapter
  const raw: RawToc[] = []
  let tocFile = ''
  const navItem = [...manifest.values()].find((m) => m.props.split(/\s+/).includes('nav'))
  const ncxItem = manifest.get(spineEl?.getAttribute('toc') ?? '') ?? [...manifest.values()].find((m) => m.type === 'application/x-dtbncx+xml')
  try {
    if (navItem) {
      tocFile = navItem.path
      const nav = new DOMParser().parseFromString(await readText(navItem.path), 'text/html')
      const toc = Array.from(nav.querySelectorAll('nav')).find((n) => (n.getAttribute('epub:type') ?? '').includes('toc')) ?? nav.querySelector('nav')
      const list = toc?.querySelector('ol')
      if (list) walkNav(list, 0, raw)
    }
    if (!raw.length && ncxItem) {
      tocFile = ncxItem.path
      const navMap = elementsNamed(parseXml(await readText(ncxItem.path)), 'navMap')[0]
      if (navMap) walkNcx(navMap, 0, raw)
    }
  } catch {
    /* a broken TOC should never stop the book opening */
  }

  let toc: TocEntry[] = raw.flatMap((entry, n): TocEntry[] => {
    const target = resolve(tocFile, entry.href)
    const section = pathToSection.get(target.path)
    if (section === undefined || !entry.title) return []
    return [{ id: `toc-${n}`, title: entry.title, level: entry.level, section, anchor: target.hash ? `s${section}-${target.hash}` : undefined }]
  })
  if (!toc.length) {
    toc = sections.flatMap((s) => {
      const heading = headingToc(parseFragment(s.html).content, s.index)[0]
      return heading ? [{ ...heading, level: 0 }] : []
    })
  }

  return {
    format: 'epub',
    meta: { title: first('title'), author: authors.join(', ') || undefined, series: series || undefined, language: first('language') },
    sections,
    toc: relativeLevels(toc),
    notices: [],
    dispose() {
      for (const url of blobUrls.values()) if (url) URL.revokeObjectURL(url)
      blobUrls.clear()
    }
  }
}
