import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import JSZip from 'jszip'

const dom = new JSDOM('<!doctype html><html><body></body></html>')
Object.assign(globalThis, { window: dom.window, document: dom.window.document, DOMParser: dom.window.DOMParser })
let blobN = 0
;(URL as any).createObjectURL = () => `blob:test/${blobN++}`
;(URL as any).revokeObjectURL = () => {}

const results: string[] = []
const ok = (name: string) => results.push(`ok   ${name}`)

const { parseText } = await import('../src/renderer/src/parsers/text')
const { parseMarkdown } = await import('../src/renderer/src/parsers/markdown')
const { parseDocx } = await import('../src/renderer/src/parsers/docx')
const { parseEpub } = await import('../src/renderer/src/parsers/epub')
const { parsePdf, buildParagraphs, extractLines, bodyHeight } = await import('../src/renderer/src/parsers/pdf')
const { parseDocument } = await import('../src/renderer/src/parsers')
const enc = (s: string) => new TextEncoder().encode(s)

// ---------- TXT
{
  const wrapped = Array.from({ length: 4 }, (_, i) => `This is hard wrapped line number ${i} of a paragraph that was wrapped.`).join('\n')
  const doc = parseText(enc(`${wrapped}\n\nSecond <b>paragraph</b> & more.\nNot wrapped.\n\n\n\nThird.`))
  const html = doc.sections[0].html
  assert.equal((html.match(/<p>/g) ?? []).length, 3)
  assert.ok(html.includes('line number 0 of a paragraph that was wrapped. This is hard wrapped'), 'hard-wrapped lines are joined')
  assert.ok(html.includes('&lt;b&gt;paragraph&lt;/b&gt; &amp; more.<br>Not wrapped.'), 'short lines keep breaks and html is escaped')
  const win = parseText(new Uint8Array([0x63, 0x61, 0x66, 0xe9])) // "café" in windows-1252, invalid utf-8
  assert.ok(win.sections[0].html.includes('café'))
  const utf16 = parseText(new Uint8Array([0xff, 0xfe, 0x68, 0x00, 0x69, 0x00]))
  assert.ok(utf16.sections[0].html.includes('hi'))
  ok('txt: paragraphs, unwrap, escaping, encodings')
}

// ---------- Markdown
{
  const md = `---\ntitle: "My Notes"\nauthor: Sam\n---\n# Top\n\nHello [site](https://example.com) and [bad](javascript:alert(1)).\n\n<script>alert(1)</script>\n<img src="x" onerror="alert(1)">\n\n![local](images/a.png)\n\n## Sub\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n\`\`\`js\nconst x = 1\n\`\`\`\n`
  const doc = parseMarkdown(enc(md))
  const html = doc.sections[0].html
  assert.equal(doc.meta.title, 'My Notes'); assert.equal(doc.meta.author, 'Sam')
  assert.ok(!/script|onerror|javascript:/i.test(html), 'unsafe content removed: ' + html)
  assert.ok(html.includes('href="https://example.com"'))
  assert.ok(html.includes('[local]') && !html.includes('images/a.png'), 'relative image replaced by alt text')
  assert.ok(html.includes('<table>') && html.includes('<pre>'))
  assert.deepEqual(doc.toc.map((t) => [t.title, t.level]), [['Top', 0], ['Sub', 1]])
  assert.ok(html.includes('id="s0-top"') || html.includes('id="s0-'), 'heading ids are section-scoped')
  ok('markdown: front matter, sanitising, tables, toc')
}

// ---------- DOCX
{
  const doc = await parseDocx(new Uint8Array(readFileSync('tests/fixtures/sample.docx')))
  const html = doc.sections[0].html
  assert.equal(doc.meta.title, 'Field Notes'); assert.equal(doc.meta.author, 'Ada Quill')
  assert.ok(html.includes('<table>') && html.includes('06:14') && html.includes('<strong>Bold run</strong>'))
  const titles = doc.toc.map((t) => `${t.level}:${t.title}`)
  assert.deepEqual(titles, ['0:Field Notes', '0:Morning', '1:Tides', '0:Evening'], `toc was ${titles}`)
  ok('docx: metadata, formatting, table, toc')
}

// ---------- EPUB
const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))
async function buildEpub(withNav: boolean): Promise<Uint8Array> {
  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip')
  zip.file('META-INF/container.xml', `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)
  zip.file('OEBPS/content.opf', `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf"><dc:title>Harbour Light</dc:title><dc:creator>A. Writer</dc:creator><dc:creator>B. Coauthor</dc:creator><dc:language>en</dc:language><meta name="calibre:series" content="Coast Tales"/></metadata><manifest>${withNav ? '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>' : '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>'}<item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/><item id="c3" href="text/ch3.xhtml" media-type="application/xhtml+xml"/><item id="img" href="images/dot.png" media-type="image/png"/></manifest><spine${withNav ? '' : ' toc="ncx"'}><itemref idref="c1"/><itemref idref="c2"/><itemref idref="c3"/></spine></package>`)
  zip.file('OEBPS/nav.xhtml', `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="text/ch1.xhtml">Chapter One</a></li><li><a href="text/ch2.xhtml">Chapter Two</a><ol><li><a href="text/ch2.xhtml#sec">Section</a></li></ol></li><li><a href="text/ch3.xhtml">Chapter Three</a></li></ol></nav></body></html>`)
  zip.file('OEBPS/toc.ncx', `<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><navMap><navPoint id="a"><navLabel><text>Chapter One</text></navLabel><content src="text/ch1.xhtml"/></navPoint><navPoint id="b"><navLabel><text>Chapter Two</text></navLabel><content src="text/ch2.xhtml"/><navPoint id="b1"><navLabel><text>Section</text></navLabel><content src="text/ch2.xhtml#sec"/></navPoint></navPoint></navMap></ncx>`)
  const x = (body: string) => `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title><style>p{color:red}</style></head><body>${body}</body></html>`
  zip.file('OEBPS/text/ch1.xhtml', x(`<h1 id="top">Chapter One</h1><p>Go <a href="ch2.xhtml#sec">forward</a>, <a href="#top">top</a>, <a href="http://example.com">web</a>, <a href="javascript:alert(1)">bad</a>, <a href="../nowhere.xhtml">dead</a>.</p><img src="../images/dot.png" alt="dot"/><script>alert(1)</script><p onclick="x()" style="color:red">click</p>`))
  zip.file('OEBPS/text/ch2.xhtml', x(`<h1>Chapter Two</h1><h2 id="sec">Section</h2><p>Body.</p><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="../images/dot.png" width="1" height="1"/></svg>`))
  zip.file('OEBPS/text/ch3.xhtml', x(`<h1>Chapter Three</h1><img src="../missing.png"/><p>End.</p>`))
  zip.file('OEBPS/images/dot.png', png)
  return zip.generateAsync({ type: 'uint8array' })
}
for (const withNav of [true, false]) {
  const doc = await parseEpub(await buildEpub(withNav))
  assert.equal(doc.sections.length, 3)
  assert.deepEqual([doc.meta.title, doc.meta.author, doc.meta.series, doc.meta.language], ['Harbour Light', 'A. Writer, B. Coauthor', 'Coast Tales', 'en'])
  const toc = doc.toc.map((t) => `${t.level}:${t.title}@${t.section}${t.anchor ? '#' + t.anchor : ''}`)
  const expected = withNav ? ['0:Chapter One@0', '0:Chapter Two@1', '1:Section@1#s1-sec', '0:Chapter Three@2'] : ['0:Chapter One@0', '0:Chapter Two@1', '1:Section@1#s1-sec']
  assert.deepEqual(toc, expected, `toc ${withNav ? 'nav' : 'ncx'} was ${toc}`)
  const [c1, c2, c3] = doc.sections.map((s) => s.html)
  assert.ok(c1.includes('data-section="1"') && c1.includes('data-anchor="s1-sec"'), 'cross-chapter link rewritten: ' + c1)
  assert.ok(c1.includes('data-anchor="s0-top"'), 'same-file anchor rewritten')
  assert.ok(c1.includes('href="http://example.com"'), 'external link kept')
  assert.ok(!/script|onclick|javascript:|style=|color:red|nowhere/.test(c1), 'unsafe or dead content removed: ' + c1)
  assert.ok(c1.includes('id="s0-top"') && c1.includes('src="blob:test/'), 'ids scoped, image from archive')
  assert.ok(c2.includes('<img') && c2.includes('blob:test/'), 'svg cover turned into img')
  assert.ok(!c3.includes('<img'), 'missing image dropped')
  doc.dispose()
  ok(`epub (${withNav ? 'nav' : 'ncx'}): metadata, toc, links, images, sanitising`)
}
{
  const bad = new JSZip(); bad.file('x.txt', 'nope')
  await assert.rejects(parseEpub(await bad.generateAsync({ type: 'uint8array' })), /container\.xml/)
  ok('epub: missing package reports a clear error')
}

// ---------- PDF: line / paragraph heuristics on synthetic lines
{
  const mk = (text: string, y: number, h = 11, x = 72, w?: number) => ({ text, x, endX: x + (w ?? text.length * 5), y, h })
  const lines = [
    mk('A Heading', 700, 20), // large, alone
    mk('First paragraph starts here and runs on to the full measure of the', 660, 11, 72, 400),
    mk('column, with an inter-', 645, 11, 72, 400),
    mk('esting hyphenated word and ends here.', 630, 11, 72, 190),
    mk('Second paragraph after an indent begins right away and fills the line', 615, 11, 90, 382),
    mk('and continues for another line to be sure.', 600, 11, 72, 210),
    mk('Third paragraph separated by blank space.', 560, 11, 72, 210)
  ]
  const paras = buildParagraphs(lines, 11)
  assert.deepEqual(paras.map((p) => p.heading), [1, 0, 0, 0], JSON.stringify(paras))
  assert.ok(paras[1].text.includes('interesting hyphenated word'), 'hyphen join: ' + paras[1].text)
  assert.ok(paras[2].text.endsWith('another line to be sure.'))
  assert.equal(bodyHeight(lines), 11)
  const runs = [
    { str: 'Hello', transform: [1, 0, 0, 11, 72, 700], width: 25, height: 11 },
    { str: 'world', transform: [1, 0, 0, 11, 102, 700], width: 25, height: 11 },
    { str: 'Next line', transform: [1, 0, 0, 11, 72, 685], width: 40, height: 11 }
  ]
  assert.deepEqual(extractLines(runs).map((l) => l.text), ['Hello world', 'Next line'])
  ok('pdf: line grouping, paragraphs, headings, hyphen joining')
}

// ---------- PDF: real files through pdf.js
{
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const assets = { standardFontDataUrl: new URL('../node_modules/pdfjs-dist/standard_fonts/', import.meta.url).href }
  const doc = await parsePdf(new Uint8Array(readFileSync('tests/fixtures/sample.pdf')), pdfjs, undefined, assets)
  const all = doc.sections.map((s) => s.html).join('\n')
  assert.equal(doc.meta.title, 'The Test Book'); assert.equal(doc.meta.author, 'R. Eader')
  assert.ok(doc.pdf && doc.pdf.numPages === doc.sections.length && doc.sections.length >= 6, `pages: ${doc.sections.length}`)
  assert.ok(!all.includes('Running Header'), 'running header removed')
  assert.ok(!/<p>\d+<\/p>/.test(all), 'page numbers removed')
  assert.equal((all.match(/<h2>Chapter \d<\/h2>/g) ?? []).length, 3, 'chapter headings detected: ' + (all.match(/<h\d>[^<]*<\/h\d>/g) ?? []).join(','))
  assert.deepEqual(doc.toc.map((t) => t.title), ['Chapter 1', 'Chapter 2', 'Chapter 3'])
  assert.ok(doc.toc[0].section === 0 && doc.toc[1].section > 0 && doc.toc[2].section > doc.toc[1].section, JSON.stringify(doc.toc))
  assert.equal(doc.pdf!.isScanned, false); assert.deepEqual(doc.notices, [])
  const startsLower = doc.sections.filter((s) => /^<p>[a-z]/.test(s.html))
  assert.equal(startsLower.length, 0, 'no page starts mid-sentence (cross-page paragraphs merged)')
  const perPage = doc.sections.slice(0, 3).map((s) => (s.html.match(/<p>/g) ?? []).length)
  assert.ok(perPage.every((n) => n >= 3 && n <= 14), 'paragraphs not split per line: ' + perPage)
  doc.dispose()
  const scanned = await parsePdf(new Uint8Array(readFileSync('tests/fixtures/scanned.pdf')), pdfjs, undefined, assets)
  assert.equal(scanned.pdf!.isScanned, true); assert.equal(scanned.notices.length, 1); assert.equal(scanned.sections.length, 3)
  scanned.dispose()
  ok(`pdf.js: ${doc.sections.length} pages, header/footer stripped, headings, outline, merge across pages, scanned detection`)
}

// ---------- dispatcher: page estimate for reflowable formats
{
  const d = await parseDocument('md', enc('# T\n\n' + 'word '.repeat(600)))
  assert.equal(d.meta.pageCount, 2)
  ok('dispatcher: estimated page count')
}

console.log(results.join('\n'))
