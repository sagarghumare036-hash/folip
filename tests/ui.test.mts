import { JSDOM } from 'jsdom'
import assert from 'node:assert/strict'

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' })
const w: any = dom.window
for (const k of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'MutationObserver', 'DOMParser', 'Event', 'KeyboardEvent', 'MouseEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLInputElement', 'HTMLButtonElement'])
  Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true })
Object.defineProperty(globalThis, 'navigator', { value: w.navigator, configurable: true })
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
;(globalThis as any).CSS = { escape: (s: string) => s }
;(globalThis as any).ResizeObserver = class { constructor(public cb: () => void) {} observe() { this.cb() } unobserve() {} disconnect() {} }
;(globalThis as any).IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} }
w.Element.prototype.scrollIntoView = () => {}
w.HTMLElement.prototype.focus = function () {}
;(globalThis as any).ResizeObserver = w.ResizeObserver = (globalThis as any).ResizeObserver

const enc = (s: string) => new TextEncoder().encode(s)
const md = '# Harbour Light\n\nThe harbour was quiet.\n\n## Tides\n\nHigh at dawn.\n'
const books = [
  { id: 1, path: '/b/harbour.md', title: 'Harbour', author: null, series: null, format: 'md', sizeBytes: 10, pageCount: null, status: 'none', favorite: false, addedAt: 2, lastOpenedAt: null, percent: 0, missing: false },
  { id: 2, path: '/b/gone.txt', title: 'Gone Book', author: 'X', series: null, format: 'txt', sizeBytes: 10, pageCount: 2, status: 'reading', favorite: true, addedAt: 1, lastOpenedAt: 5, percent: 30, missing: true }
]
const saved: any[] = []
const { DEFAULT_SETTINGS } = await import('../src/shared/types')
;(w as any).api = (globalThis as any).window.api = {
  pickFiles: async () => [], pathForFile: () => '', addFiles: async () => ({ added: [], duplicates: [], failed: [] }),
  listBooks: async () => books.map((b) => ({ ...b })), removeBook: async () => {},
  updateBook: async (id: number, patch: any) => ({ ...books.find((b) => b.id === id)!, ...(patch.title ? { title: patch.title } : {}), ...(patch.pageCount !== undefined ? { pageCount: patch.pageCount } : {}), lastOpenedAt: 9 }),
  readBookFile: async (id: number) => { if (id === 2) throw new Error('The file is no longer at /b/gone.txt'); return enc(md) },
  getProgress: async () => null, saveProgress: async (id: number, p: any) => void saved.push([id, p]),
  getSettings: async () => ({ ...DEFAULT_SETTINGS }), saveSettings: async () => {}, openExternal: async () => {}
}

const React = await import('react')
const { act } = React
const { createRoot } = await import('react-dom/client')
const { default: App } = await import('../src/renderer/src/App')
const { useApp } = await import('../src/renderer/src/store')

const root = createRoot(document.getElementById('root')!)
const settle = async (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
const text = () => document.body.textContent ?? ''
const click = async (el: Element | null | undefined) => { assert.ok(el, 'element to click exists'); await act(async () => { el!.dispatchEvent(new w.MouseEvent('click', { bubbles: true })) }); await settle() }
const byLabel = (l: string) => document.querySelector(`[aria-label="${l}"]`)
const out: string[] = []

await act(async () => root.render(React.createElement(App)))
await settle(60)
assert.ok(text().includes('Add a book to start reading') || text().includes('Pick up where you left off'))
assert.ok(text().includes('Harbour') && text().includes('Gone Book'), 'library lists both books')
assert.ok(text().includes('File not found'), 'missing file flagged')
out.push('ok   app mounts: welcome screen + library list, missing file flagged')

// open a book
await click([...document.querySelectorAll('li button')].find((b) => b.textContent?.includes('Harbour')))
await settle(80)
assert.ok(text().includes('The harbour was quiet.'), 'document text rendered')
assert.equal(document.querySelectorAll('[role=tab]').length, 1)
assert.ok(useApp.getState().books.find((b) => b.id === 1)!.pageCount !== null, 'metadata synced after first open')
out.push('ok   open book: tab appears, markdown rendered, metadata synced')

// contents panel
await click(byLabel('Contents'))
assert.ok(useApp.getState().tocOpen)
const tocBtn = [...document.querySelectorAll('aside[aria-label=Contents] nav button')].map((b) => b.textContent)
assert.deepEqual(tocBtn, ['Harbour Light', 'Tides'], String(tocBtn))
await click([...document.querySelectorAll('aside[aria-label=Contents] nav button')][1])
assert.equal(useApp.getState().tocOpen, false)
out.push('ok   contents panel lists headings and closes on select')

// settings + layout switch + theme
await click(byLabel('Reading settings'))
assert.ok(useApp.getState().settingsOpen)
await click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Paginated'))
assert.equal(useApp.getState().settings.layout, 'paged')
await settle(60)
assert.ok(document.querySelector('.reader-prose.paged'), 'paged reader mounted')
await click([...document.querySelectorAll('button')].find((b) => b.textContent?.endsWith('Night')))
assert.equal(document.documentElement.dataset.theme, 'night')
await click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Continuous scroll'))
assert.ok(document.querySelector('.reader-prose:not(.paged)'), 'scroll reader mounted again')
out.push('ok   settings: paginated <-> scroll, theme applied to <html>')

// open the missing book -> error state, then close both tabs
await click([...document.querySelectorAll('li button')].find((b) => b.textContent?.includes('Gone Book')))
await settle(80)
assert.ok(text().includes("This book couldn't be opened") && text().includes('no longer at'), 'error state shows message')
assert.ok(text().includes('Remove from library'), 'missing file offers removal')
await click(byLabel('Close Gone Book'))
await click(byLabel('Close Harbour Light'))
assert.equal(document.querySelectorAll('[role=tab]').length, 0)
assert.ok(text().includes('Pick up where you left off'), 'back to welcome with recents')
out.push('ok   missing file: clear error + remove option; closing tabs returns to welcome')

console.log(out.join('\n'))
root.unmount()
