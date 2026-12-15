/**
 * Ordered migrations. The database's `user_version` is the number of migrations already applied.
 * Never edit a released migration: append a new one.
 *
 * Locators and audio positions are stored as JSON text so the reader can evolve them without a migration.
 * Highlight offsets are character offsets into a section's text content (the parser's sections are stable).
 */
export const MIGRATIONS: string[] = [
  /* 1: initial schema */ `
  CREATE TABLE books (
    id              INTEGER PRIMARY KEY,
    path            TEXT    NOT NULL UNIQUE,
    hash            TEXT    NOT NULL UNIQUE,          -- sha-256 of the file; the de-duplication key
    title           TEXT    NOT NULL,
    author          TEXT,
    series          TEXT,
    series_index    REAL,
    format          TEXT    NOT NULL,
    size_bytes      INTEGER NOT NULL,
    page_count      INTEGER,
    cover_path      TEXT,
    status          TEXT    NOT NULL DEFAULT 'none' CHECK (status IN ('none','reading','to-read','read')),
    favorite        INTEGER NOT NULL DEFAULT 0,
    added_at        INTEGER NOT NULL,
    last_opened_at  INTEGER
  );
  CREATE INDEX idx_books_status ON books(status);
  CREATE INDEX idx_books_author ON books(author);
  CREATE INDEX idx_books_series ON books(series);
  CREATE INDEX idx_books_opened ON books(last_opened_at);

  CREATE TABLE progress (
    book_id     INTEGER PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
    locator     TEXT    NOT NULL,                      -- JSON: { section, ratio, pdfPage? }
    percent     REAL    NOT NULL DEFAULT 0,            -- 0-100
    audio       TEXT,                                  -- JSON: { section, sentence }
    updated_at  INTEGER NOT NULL
  );

  CREATE TABLE bookmarks (
    id          INTEGER PRIMARY KEY,
    book_id     INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    locator     TEXT    NOT NULL,
    label       TEXT,
    created_at  INTEGER NOT NULL
  );
  CREATE INDEX idx_bookmarks_book ON bookmarks(book_id);

  CREATE TABLE highlights (
    id            INTEGER PRIMARY KEY,
    book_id       INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    section       INTEGER NOT NULL,
    start_offset  INTEGER NOT NULL,
    end_offset    INTEGER NOT NULL,
    color         TEXT    NOT NULL,
    text          TEXT    NOT NULL,                    -- the highlighted text, kept for export
    created_at    INTEGER NOT NULL
  );
  CREATE INDEX idx_highlights_book ON highlights(book_id, section);

  CREATE TABLE notes (
    id            INTEGER PRIMARY KEY,
    book_id       INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    highlight_id  INTEGER REFERENCES highlights(id) ON DELETE CASCADE,
    section       INTEGER NOT NULL,
    body          TEXT    NOT NULL,
    created_at    INTEGER NOT NULL,
    updated_at    INTEGER NOT NULL
  );
  CREATE INDEX idx_notes_book ON notes(book_id);

  CREATE TABLE collections (
    id          INTEGER PRIMARY KEY,
    name        TEXT    NOT NULL UNIQUE,
    created_at  INTEGER NOT NULL
  );
  CREATE TABLE collection_books (
    collection_id  INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    book_id        INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    PRIMARY KEY (collection_id, book_id)
  );

  CREATE TABLE watched_folders (
    id        INTEGER PRIMARY KEY,
    path      TEXT    NOT NULL UNIQUE,
    added_at  INTEGER NOT NULL
  );

  CREATE TABLE settings (
    key    TEXT PRIMARY KEY,
    value  TEXT NOT NULL                               -- JSON
  );

  -- Library-wide full-text search: one row per book section.
  CREATE VIRTUAL TABLE book_fts USING fts5(
    content,
    book_id UNINDEXED,
    section UNINDEXED,
    tokenize = 'unicode61 remove_diacritics 2'
  );
  `
]
