import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { CH, type BookPatch, type Result } from '@shared/ipc'
import { DEFAULT_SETTINGS, FORMAT_BY_EXTENSION, type ReaderSettings, type ReadingProgress } from '@shared/types'
import type { Repo } from './db/repo'
import { addFiles } from './library'

/** Only web links and mail links ever leave the app. */
export function openExternalSafe(url: string): void {
  try {
    const { protocol } = new URL(url)
    if (protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:') void shell.openExternal(url)
  } catch {
    /* not a URL: ignore */
  }
}

function handle<A extends unknown[], T>(channel: string, fn: (...args: A) => T | Promise<T>): void {
  ipcMain.handle(channel, async (_event, ...args): Promise<Result<T>> => {
    try {
      return { ok: true, data: await fn(...(args as A)) }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}

function asId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) throw new Error('Invalid book id')
  return value
}

export function registerIpc(repo: Repo): void {
  const withMissingFlag = <T extends { path: string; missing: boolean }>(book: T): T => ({
    ...book,
    missing: !existsSync(book.path)
  })

  handle(CH.pickFiles, async () => {
    const parent = BrowserWindow.getFocusedWindow() ?? undefined
    const options: Electron.OpenDialogOptions = {
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Documents', extensions: Object.keys(FORMAT_BY_EXTENSION) },
        { name: 'All files', extensions: ['*'] }
      ]
    }
    const picked = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    return picked.canceled ? [] : picked.filePaths
  })

  handle(CH.addFiles, async (paths: string[]) => {
    if (!Array.isArray(paths) || paths.some((p) => typeof p !== 'string')) throw new Error('Invalid file list')
    const result = await addFiles(repo, paths)
    return {
      added: result.added.map(withMissingFlag),
      duplicates: result.duplicates.map(withMissingFlag),
      failed: result.failed
    }
  })

  handle(CH.listBooks, () => repo.listBooks().map(withMissingFlag))

  handle(CH.removeBook, (id: number) => repo.deleteBook(asId(id)))

  handle(CH.updateBook, (id: number, patch: BookPatch) => {
    repo.updateBook(asId(id), patch)
    const book = repo.getBook(id)
    if (!book) throw new Error('Book not found')
    return withMissingFlag(book)
  })

  handle(CH.readFile, async (id: number) => {
    const book = repo.getBook(asId(id))
    if (!book) throw new Error('Book not found')
    if (!existsSync(book.path)) throw new Error(`The file is no longer at ${book.path}`)
    return await readFile(book.path) // arrives in the renderer as a Uint8Array
  })

  handle(CH.getProgress, (id: number) => repo.getProgress(asId(id)))
  handle(CH.saveProgress, (id: number, progress: ReadingProgress) => repo.saveProgress(asId(id), progress))

  handle(CH.getSettings, (): ReaderSettings => ({ ...DEFAULT_SETTINGS, ...repo.getSetting<Partial<ReaderSettings>>('reader') }))
  handle(CH.saveSettings, (settings: ReaderSettings) => repo.setSetting('reader', settings))

  handle(CH.openExternal, (url: string) => openExternalSafe(url))
}
