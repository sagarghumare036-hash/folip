# Folio

An offline-first desktop reader for PDF, EPUB, DOCX, plain text and Markdown, with a ReadEra-style library.
Electron + React + TypeScript + Tailwind, with SQLite for the library, progress and (later) annotations.

This is **Phase 1 (architecture) and Phase 2 (reader UI and parsers)**. Text-to-speech (Phase 3) and folder
scanning, OCR, bookmarks, highlights and notes (Phase 4) are designed for but not built yet; see the end.

## Run it

Needs Node 22.12 or newer.

```powershell
npm install        # also rebuilds better-sqlite3 for Electron and copies pdf.js fonts/CMaps
npm run dev        # development, with hot reload
npm test           # parsers, database layer and UI flows
npm run build      # typecheck + production bundles in ./out
npm run preview    # run the production bundles
npm run dist       # installer in ./dist (NSIS / dmg / AppImage)
```

**Windows note:** `better-sqlite3` is a native module. `npm install` downloads a prebuilt binary when one exists for this
Electron version; if not, it compiles, which needs Visual Studio Build Tools ("Desktop development with C++") and Python.

## Layout

```
src/
  shared/            types and the IPC contract, imported by all three processes
    types.ts         Book, Locator, ReaderSettings, supported formats
    ipc.ts           channel names and the FolioApi interface behind window.api
  main/              Node side: windows, SQLite, file access
    index.ts         app lifecycle; serves the UI from folio://app (not file://)
    ipc.ts           every handler, wrapped so errors come back as { ok: false, error }
    library.ts       add files: sha-256 de-duplication, follows moved files
    db/schema.ts     ordered migrations; the full schema for all four phases
    db/repo.ts       queries (books, progress, settings)
  preload/index.ts   the only bridge: contextBridge -> window.api
  renderer/src/      React UI
    parsers/         one module per format -> ParsedDocument (see below)
    components/      Sidebar, TabBar, ReaderPane, Reader (scroll + paged), PdfLayoutView, TocPanel, SettingsDrawer
    lib/             theme, document cache
    store.ts         app state (zustand)
tests/               parsers (real EPUB/DOCX/PDF fixtures), database layer, UI flows in jsdom
scripts/             copies pdf.js assets into the renderer
```

## How it fits together

**Parsers.** Each format turns bytes into the same `ParsedDocument`: `sections` of already-sanitised HTML (a chapter, a PDF
page, or one section for short texts), a `toc`, metadata, and a `dispose()`. The reader only knows this shape, so a new
format is one parser plus one line in `parsers/index.ts` and `FORMAT_BY_EXTENSION`. Text-to-speech, highlights and search
will work on `sections`, whatever the source format.

- **PDF** reflow rebuilds paragraphs and headings from pdf.js text positions, drops repeated headers and page numbers,
  joins hyphenated words and paragraphs that cross a page break. Original-layout mode draws pages to canvases lazily.
  A PDF with almost no text is detected as scanned and opens in original layout.
- **EPUB** is read directly from the zip: package file, spine, EPUB 3 nav or NCX contents, images as blob URLs, internal
  links rewritten to in-app jumps.
- **DOCX** uses mammoth plus the file's own title and author. **Markdown** supports front matter and GFM.
  **TXT** detects UTF-8/16 and Windows-1252, and unwraps old hard-wrapped books.

**Security.** The renderer is sandboxed with context isolation, no Node, and a strict CSP. All document HTML goes through
DOMPurify (no scripts, styles, forms or embeds; only embedded or in-archive images). Only http, https and mailto links
leave the app. Nothing touches the network.

**Library.** Identical content is never added twice, even under different names or folders. If a known file moves, its
row (and progress) follows it. On first open, a book's own title, author and series replace the file-name placeholder.
Reading progress is saved as you read, per book; finishing a book moves it to *Have read*.

**Database.** `db/schema.ts` already has the tables later phases need (bookmarks, highlights with character offsets,
notes, collections, watched folders, and an FTS5 table for library-wide search). Add changes as a new migration.

## Shortcuts

`Ctrl+O` add files, `Ctrl+W` close tab, `Ctrl+Tab` / `Ctrl+Shift+Tab` (or `Ctrl+PageDown/Up`) switch tabs,
`Ctrl+B` library, `Ctrl+,` reading settings, `Esc` close panels. In paginated mode: arrows, `PageUp/Down`, `Space`.

## Not built yet

- **Phase 3:** sentence chunking, audio bar, voices, speed/pitch, karaoke highlighting, sleep timer.
- **Phase 4:** folder watching, covers, collections/authors/series/formats shelves, bookmarks, highlights, notes export,
  library-wide search, OCR for scanned PDFs (they currently open as page images with no reflow).
- **Formats:** MOBI, AZW3, FB2, DJVU, ODT, RTF, HTML, CSV/JSON/XML, source code, images.
- Side-by-side split view, password-protected PDFs, text selection in original-layout PDF mode.
- Remote images in Markdown (relative and web images are replaced by their alt text, since the app is offline).

## What has and hasn't been verified

`npm test` and `npm run build` pass. The tests run the real parsers on generated EPUB (nav and NCX), DOCX and PDF
files, the real schema and library code (on Node's SQLite, since the native binary is platform-specific), and mount the
real React app in jsdom against a fake `window.api`. **The Electron shell itself (window, custom protocol, preload, native
SQLite, pdf.js canvas rendering, CSS column pagination) has not been run on a display**, so expect to find rough edges there
on first launch.
