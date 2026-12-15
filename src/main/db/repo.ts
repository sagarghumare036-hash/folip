import type { Book, BookFormat, ReadingProgress, ReadingStatus } from '@shared/types'
import type { BookPatch } from '@shared/ipc'
import type { Db } from './index'

type BookRow = Omit<Book, 'favorite' | 'missing' | 'format' | 'status'> & {
  favorite: number
  format: string
  status: string
}

const SELECT_BOOK = `
  SELECT b.id, b.path, b.title, b.author, b.series, b.format,
         b.size_bytes AS sizeBytes, b.page_count AS pageCount, b.status, b.favorite,
         b.added_at AS addedAt, b.last_opened_at AS lastOpenedAt,
         COALESCE(p.percent, 0) AS percent
  FROM books b LEFT JOIN progress p ON p.book_id = b.id`

function toBook(row: BookRow): Book {
  return {
    ...row,
    format: row.format as BookFormat,
    status: row.status as ReadingStatus,
    favorite: row.favorite === 1,
    missing: false
  }
}

export interface NewBook {
  path: string
  hash: string
  title: string
  format: BookFormat
  sizeBytes: number
}

export function createRepo(db: Db) {
  const get = db.prepare(`${SELECT_BOOK} WHERE b.id = ?`)
  const list = db.prepare(`${SELECT_BOOK} ORDER BY COALESCE(b.last_opened_at, b.added_at) DESC`)
  const byHash = db.prepare(`SELECT id, path FROM books WHERE hash = ?`)
  const byPath = db.prepare(`SELECT id FROM books WHERE path = ?`)

  return {
    listBooks(): Book[] {
      return (list.all() as BookRow[]).map(toBook)
    },

    getBook(id: number): Book | null {
      const row = get.get(id) as BookRow | undefined
      return row ? toBook(row) : null
    },

    findByHash(hash: string): { id: number; path: string } | null {
      return (byHash.get(hash) as { id: number; path: string } | undefined) ?? null
    },

    findByPath(path: string): { id: number } | null {
      return (byPath.get(path) as { id: number } | undefined) ?? null
    },

    insertBook(b: NewBook): number {
      const info = db
        .prepare(
          `INSERT INTO books (path, hash, title, format, size_bytes, added_at)
           VALUES (@path, @hash, @title, @format, @sizeBytes, @now)`
        )
        .run({ ...b, now: Date.now() })
      return Number(info.lastInsertRowid)
    },

    /** The file changed on disk, or moved: keep the row (and its progress) and update what points at it. */
    updateFile(id: number, fields: { path?: string; hash?: string; sizeBytes?: number }): void {
      const sets: string[] = []
      const params: Record<string, unknown> = { id }
      if (fields.path !== undefined) (sets.push('path = @path'), (params.path = fields.path))
      if (fields.hash !== undefined) (sets.push('hash = @hash'), (params.hash = fields.hash))
      if (fields.sizeBytes !== undefined) (sets.push('size_bytes = @sizeBytes'), (params.sizeBytes = fields.sizeBytes))
      if (sets.length) db.prepare(`UPDATE books SET ${sets.join(', ')} WHERE id = @id`).run(params)
    },

    updateBook(id: number, patch: BookPatch): void {
      const sets: string[] = []
      const params: Record<string, unknown> = { id }
      if (patch.title !== undefined && patch.title.trim()) {
        sets.push('title = @title')
        params.title = patch.title.trim()
      }
      if (patch.author !== undefined) (sets.push('author = @author'), (params.author = patch.author))
      if (patch.series !== undefined) (sets.push('series = @series'), (params.series = patch.series))
      if (patch.pageCount !== undefined) (sets.push('page_count = @pageCount'), (params.pageCount = patch.pageCount))
      if (patch.status !== undefined) (sets.push('status = @status'), (params.status = patch.status))
      if (patch.favorite !== undefined) (sets.push('favorite = @favorite'), (params.favorite = patch.favorite ? 1 : 0))
      if (patch.touchOpened) {
        sets.push('last_opened_at = @now', `status = CASE WHEN status = 'none' THEN 'reading' ELSE status END`)
        params.now = Date.now()
      }
      if (sets.length) db.prepare(`UPDATE books SET ${sets.join(', ')} WHERE id = @id`).run(params)
    },

    deleteBook(id: number): void {
      db.prepare(`DELETE FROM books WHERE id = ?`).run(id)
    },

    getProgress(bookId: number): ReadingProgress | null {
      const row = db.prepare(`SELECT locator, percent, audio FROM progress WHERE book_id = ?`).get(bookId) as
        | { locator: string; percent: number; audio: string | null }
        | undefined
      if (!row) return null
      return {
        locator: JSON.parse(row.locator),
        percent: row.percent,
        audio: row.audio ? JSON.parse(row.audio) : null
      }
    },

    saveProgress(bookId: number, p: ReadingProgress): void {
      db.transaction(() => {
        db.prepare(
          `INSERT INTO progress (book_id, locator, percent, audio, updated_at)
           VALUES (@bookId, @locator, @percent, @audio, @now)
           ON CONFLICT(book_id) DO UPDATE SET
             locator = excluded.locator, percent = excluded.percent,
             audio = COALESCE(excluded.audio, progress.audio), updated_at = excluded.updated_at`
        ).run({
          bookId,
          locator: JSON.stringify(p.locator),
          percent: p.percent,
          audio: p.audio ? JSON.stringify(p.audio) : null,
          now: Date.now()
        })
        // Reaching the end finishes the book.
        db.prepare(`UPDATE books SET status = 'read' WHERE id = ? AND status IN ('none','reading') AND ? >= 98`).run(
          bookId,
          p.percent
        )
      })()
    },

    getSetting<T>(key: string): T | null {
      const row = db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as { value: string } | undefined
      return row ? (JSON.parse(row.value) as T) : null
    },

    setSetting(key: string, value: unknown): void {
      db.prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      ).run(key, JSON.stringify(value))
    }
  }
}

export type Repo = ReturnType<typeof createRepo>
