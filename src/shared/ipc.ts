import type { Book, ReaderSettings, ReadingProgress, ReadingStatus } from './types'

export const CH = {
  pickFiles: 'dialog:pickFiles',
  addFiles: 'library:addFiles',
  listBooks: 'library:list',
  removeBook: 'library:remove',
  updateBook: 'library:update',
  readFile: 'file:read',
  getProgress: 'progress:get',
  saveProgress: 'progress:save',
  getSettings: 'settings:get',
  saveSettings: 'settings:save',
  openExternal: 'shell:openExternal'
} as const

export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

export interface AddFilesResult {
  added: Book[]
  /** Files whose content is already in the library (matched by hash). */
  duplicates: Book[]
  failed: { path: string; error: string }[]
}

export interface BookPatch {
  title?: string
  author?: string | null
  series?: string | null
  pageCount?: number | null
  status?: ReadingStatus
  favorite?: boolean
  /** Stamp last-opened time; moves an unread book to "reading". */
  touchOpened?: boolean
}

/** The API the preload script exposes as `window.api`. */
export interface FolioApi {
  pickFiles(): Promise<string[]>
  /** Absolute path of a File from a drag-and-drop or <input>. */
  pathForFile(file: File): string
  addFiles(paths: string[]): Promise<AddFilesResult>
  listBooks(): Promise<Book[]>
  removeBook(id: number): Promise<void>
  updateBook(id: number, patch: BookPatch): Promise<Book>
  readBookFile(id: number): Promise<Uint8Array>
  getProgress(id: number): Promise<ReadingProgress | null>
  saveProgress(id: number, progress: ReadingProgress): Promise<void>
  getSettings(): Promise<ReaderSettings>
  saveSettings(settings: ReaderSettings): Promise<void>
  openExternal(url: string): Promise<void>
}
