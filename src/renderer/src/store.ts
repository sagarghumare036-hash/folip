import { create } from 'zustand'
import { DEFAULT_SETTINGS, type Book, type ReaderSettings } from '@shared/types'
import type { BookPatch } from '@shared/ipc'
import { releaseDocument } from '@/lib/documents'

export type Shelf = 'all' | 'reading' | 'to-read' | 'read' | 'favorites'
export interface Toast {
  id: number
  text: string
  tone: 'info' | 'error'
}

interface AppState {
  ready: boolean
  books: Book[]
  settings: ReaderSettings
  /** Open tabs, as book ids, in order. */
  tabs: number[]
  activeId: number | null
  shelf: Shelf
  query: string
  sidebarOpen: boolean
  settingsOpen: boolean
  tocOpen: boolean
  toast: Toast | null
  dragging: boolean

  init(): Promise<void>
  notify(text: string, tone?: Toast['tone']): void
  pickAndAdd(): Promise<void>
  addPaths(paths: string[]): Promise<void>
  openBook(id: number): Promise<void>
  activate(id: number): void
  closeTab(id: number): void
  patchBook(id: number, patch: BookPatch): Promise<void>
  removeBook(id: number): Promise<void>
  setBookPercent(id: number, percent: number): void
  setSettings(patch: Partial<ReaderSettings>): void
}

let toastSeq = 0
let toastTimer = 0
let saveTimer = 0
const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path

export const useApp = create<AppState>((set, get) => {
  const replaceBook = (book: Book) => set((s) => ({ books: s.books.map((b) => (b.id === book.id ? book : b)) }))

  return {
    ready: false,
    books: [],
    settings: DEFAULT_SETTINGS,
    tabs: [],
    activeId: null,
    shelf: 'all',
    query: '',
    sidebarOpen: true,
    settingsOpen: false,
    tocOpen: false,
    toast: null,
    dragging: false,

    async init() {
      try {
        const [books, settings] = await Promise.all([window.api.listBooks(), window.api.getSettings()])
        set({ books, settings, ready: true })
      } catch (err) {
        set({ ready: true })
        get().notify(`Couldn't load your library: ${(err as Error).message}`, 'error')
      }
    },

    notify(text, tone = 'info') {
      const id = ++toastSeq
      set({ toast: { id, text, tone } })
      window.clearTimeout(toastTimer)
      toastTimer = window.setTimeout(() => set((s) => (s.toast?.id === id ? { toast: null } : {})), 5000)
    },

    async pickAndAdd() {
      try {
        await get().addPaths(await window.api.pickFiles())
      } catch (err) {
        get().notify((err as Error).message, 'error')
      }
    },

    async addPaths(paths) {
      if (!paths.length) return
      try {
        const res = await window.api.addFiles(paths)
        const incoming = new Map([...res.added, ...res.duplicates].map((b) => [b.id, b]))
        set((s) => {
          const known = new Set(s.books.map((b) => b.id))
          const fresh = res.added.filter((b) => !known.has(b.id))
          return { books: [...fresh, ...s.books.map((b) => incoming.get(b.id) ?? b)] }
        })

        const parts: string[] = []
        if (res.added.length) parts.push(`Added ${res.added.length} ${res.added.length === 1 ? 'book' : 'books'}`)
        if (res.duplicates.length) parts.push(`${res.duplicates.length} already in your library`)
        for (const f of res.failed) parts.push(`Couldn't add ${fileName(f.path)}: ${f.error}`)
        if (parts.length) get().notify(parts.join('. '), res.failed.length && !res.added.length && !res.duplicates.length ? 'error' : 'info')

        const target = res.added[0] ?? res.duplicates[0]
        if (target) await get().openBook(target.id)
      } catch (err) {
        get().notify((err as Error).message, 'error')
      }
    },

    async openBook(id) {
      set((s) => ({ tabs: s.tabs.includes(id) ? s.tabs : [...s.tabs, id], activeId: id, tocOpen: false }))
      try {
        replaceBook(await window.api.updateBook(id, { touchOpened: true }))
      } catch {
        /* the reader pane reports a missing file itself */
      }
    },

    activate(id) {
      set({ activeId: id, tocOpen: false })
    },

    closeTab(id) {
      const { tabs, activeId } = get()
      const i = tabs.indexOf(id)
      if (i < 0) return
      const next = tabs.filter((t) => t !== id)
      set({ tabs: next, activeId: activeId === id ? (next[i] ?? next[i - 1] ?? null) : activeId, tocOpen: false })
      releaseDocument(id)
    },

    async patchBook(id, patch) {
      try {
        replaceBook(await window.api.updateBook(id, patch))
      } catch (err) {
        get().notify((err as Error).message, 'error')
      }
    },

    async removeBook(id) {
      get().closeTab(id)
      try {
        await window.api.removeBook(id)
        set((s) => ({ books: s.books.filter((b) => b.id !== id) }))
      } catch (err) {
        get().notify((err as Error).message, 'error')
      }
    },

    setBookPercent(id, percent) {
      set((s) => ({ books: s.books.map((b) => (b.id === id ? { ...b, percent } : b)) }))
    },

    setSettings(patch) {
      const settings = { ...get().settings, ...patch }
      set({ settings })
      window.clearTimeout(saveTimer)
      saveTimer = window.setTimeout(() => void window.api.saveSettings(settings).catch(() => undefined), 400)
    }
  }
})
