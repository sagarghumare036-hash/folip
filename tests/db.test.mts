import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Minimal better-sqlite3 look-alike over node:sqlite, enough for this app's queries.
class Shim {
  raw = new DatabaseSync(':memory:')
  pragma(s: string, o?: { simple?: boolean }) {
    if (s.includes('=')) { this.raw.exec(`PRAGMA ${s}`); return }
    const row = this.raw.prepare(`PRAGMA ${s}`).get() as Record<string, unknown>
    return o?.simple ? Object.values(row)[0] : row
  }
  exec(sql: string) { this.raw.exec(sql) }
  prepare(sql: string) { const st = this.raw.prepare(sql); return { run: (...a: any[]) => st.run(...a), get: (...a: any[]) => st.get(...a), all: (...a: any[]) => st.all(...a) } }
  transaction<T extends (...a: any[]) => any>(fn: T) { return ((...a: any[]) => { this.raw.exec('BEGIN'); try { const r = fn(...a); this.raw.exec('COMMIT'); return r } catch (e) { this.raw.exec('ROLLBACK'); throw e } }) as T }
}

const { MIGRATIONS } = await import('../src/main/db/schema')
const { createRepo } = await import('../src/main/db/repo')
const { addFiles } = await import('../src/main/library')

const db = new Shim()
db.pragma('foreign_keys = ON')
for (let v = 0; v < MIGRATIONS.length; v++) db.transaction(() => { db.exec(MIGRATIONS[v]); db.pragma(`user_version = ${v + 1}`) })()
assert.equal(db.pragma('user_version', { simple: true }), MIGRATIONS.length)
const tables = (db.prepare(`SELECT name FROM sqlite_master WHERE type IN ('table')`).all() as { name: string }[]).map((t) => t.name)
for (const t of ['books', 'progress', 'bookmarks', 'highlights', 'notes', 'collections', 'collection_books', 'watched_folders', 'settings', 'book_fts']) assert.ok(tables.includes(t), `missing table ${t}`)
db.prepare(`INSERT INTO book_fts (content, book_id, section) VALUES ('the harbour was quiet', 1, 0)`).run()
assert.equal((db.prepare(`SELECT book_id FROM book_fts WHERE book_fts MATCH 'harbour'`).all() as unknown[]).length, 1)
const repo = createRepo(db as any)

const dir = mkdtempSync(join(tmpdir(), 'folio-'))
const a = join(dir, 'My_Book.txt'); writeFileSync(a, 'hello world')
const b = join(dir, 'copy.txt'); writeFileSync(b, 'hello world')        // same content
const c = join(dir, 'doc.md'); writeFileSync(c, '# hi')
const bad = join(dir, 'x.mobi'); writeFileSync(bad, 'nope')

let r = await addFiles(repo, [a, b, c, bad, a])
assert.equal(r.added.length, 2, 'two distinct files added'); assert.equal(r.duplicates.length, 1, 'copy detected by hash'); assert.equal(r.failed.length, 1)
assert.match(r.failed[0].error, /mobi/)
assert.equal(r.added[0].title, 'My Book'); assert.equal(r.added[0].format, 'txt'); assert.equal(r.duplicates[0].id, r.added[0].id)
const id = r.added[0].id

// moved file keeps its row and progress
repo.saveProgress(id, { locator: { section: 2, ratio: 0.4 }, percent: 40, audio: { section: 1, sentence: 7 } })
const moved = join(dir, 'moved.txt'); renameSync(a, moved)
r = await addFiles(repo, [moved])
assert.equal(r.duplicates.length, 1); assert.equal(repo.getBook(id)!.path, moved); assert.equal(repo.getProgress(id)!.percent, 40)

// progress: saving without audio keeps the stored audio position; reaching the end marks the book read
repo.saveProgress(id, { locator: { section: 3, ratio: 0.99 }, percent: 99 })
assert.deepEqual(repo.getProgress(id)!.audio, { section: 1, sentence: 7 })
assert.equal(repo.getBook(id)!.status, 'read'); assert.equal(repo.getBook(id)!.percent, 99)

// patching, touchOpened, favourite
repo.updateBook(r.duplicates[0].id, { status: 'none', favorite: true, author: 'Ada', pageCount: 3 })
repo.updateBook(id, { touchOpened: true })
const bk = repo.getBook(id)!
assert.equal(bk.favorite, true); assert.equal(bk.author, 'Ada'); assert.equal(bk.status, 'reading', 'opening an unshelved book moves it to reading'); assert.ok(bk.lastOpenedAt)
const other = repo.listBooks().find((x) => x.id !== id)!
repo.updateBook(other.id, { touchOpened: true }); assert.equal(repo.getBook(other.id)!.status, 'reading')

// settings round trip, cascade delete
repo.setSetting('reader', { fontSize: 22 }); assert.deepEqual(repo.getSetting('reader'), { fontSize: 22 })
repo.deleteBook(id); assert.equal(repo.getProgress(id), null); assert.equal(repo.listBooks().length, 1)
rmSync(dir, { recursive: true })
console.log('ok   db: migrations incl. FTS5, hash de-duplication, moved files, progress/audio, status rules, settings, cascade')
