import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BookPatch } from '@shared/ipc'
import type { Book, Locator } from '@shared/types'
import { loadDocument, recallLocator, rememberLocator } from '@/lib/documents'
import { isDarkTheme } from '@/lib/theme'
import type { ParsedDocument, TocEntry } from '@/parsers'
import { useApp } from '@/store'
import { PdfLayoutView } from './PdfLayoutView'
import { PagedReader, ScrollReader, type Jump } from './Reader'
import { TocPanel } from './TocPanel'

type Load =
  | { status: 'loading'; progress: number }
  | { status: 'error'; message: string }
  | { status: 'ready'; doc: ParsedDocument; saved: Locator | null }

/** The first time a book opens, its own metadata replaces the placeholder taken from the file name. */
function metadataPatch(book: Book, doc: ParsedDocument): BookPatch | null {
  if (book.author !== null || book.pageCount !== null) return null
  const patch: BookPatch = { pageCount: doc.meta.pageCount ?? null }
  const title = doc.meta.title?.trim()
  if (title && title.length < 200 && !/^untitled/i.test(title)) patch.title = title
  if (doc.meta.author) patch.author = doc.meta.author
  if (doc.meta.series) patch.series = doc.meta.series
  return patch
}

export function ReaderPane({ book }: { book: Book }) {
  const settings = useApp((s) => s.settings)
  const tocOpen = useApp((s) => s.tocOpen)
  const bookId = book.id
  const [load, setLoad] = useState<Load>({ status: 'loading', progress: 0 })
  const [jump, setJump] = useState<Jump | null>(null)
  const [pos, setPos] = useState({ section: 0, percent: book.percent })
  const pending = useRef<{ locator: Locator; percent: number } | null>(null)
  const timer = useRef(0)

  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    const p = pending.current
    if (!p) return
    pending.current = null
    void window.api.saveProgress(bookId, { locator: p.locator, percent: p.percent }).catch(() => undefined)
    useApp.getState().setBookPercent(bookId, p.percent)
  }, [bookId])

  const report = useCallback(
    (locator: Locator, percent: number) => {
      rememberLocator(bookId, locator)
      pending.current = { locator, percent }
      setPos({ section: locator.section, percent })
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(flush, 800)
    },
    [bookId, flush]
  )

  // Save on the way out: tab switch, tab close, app close.
  useEffect(() => {
    window.addEventListener('beforeunload', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      flush()
    }
  }, [flush])

  useEffect(() => {
    let cancelled = false
    setLoad({ status: 'loading', progress: 0 })
    void (async () => {
      try {
        const [doc, progress] = await Promise.all([
          loadDocument(book, (progress) => !cancelled && setLoad({ status: 'loading', progress })),
          window.api.getProgress(bookId)
        ])
        if (cancelled) return
        const saved = progress?.locator ?? null
        setPos({ section: (recallLocator(bookId) ?? saved)?.section ?? 0, percent: progress?.percent ?? book.percent })
        setLoad({ status: 'ready', doc, saved })
        const patch = metadataPatch(book, doc)
        if (patch) void useApp.getState().patchBook(bookId, patch)
      } catch (err) {
        if (!cancelled) setLoad({ status: 'error', message: err instanceof Error ? err.message : String(err) })
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId])

  const ready = load.status === 'ready' ? load : null
  const mode: 'reflow' | 'layout' = ready?.doc.pdf ? (ready.doc.pdf.isScanned ? 'layout' : settings.pdfMode) : 'reflow'
  // Readers only read their start position when they mount, which is exactly when mode or layout changes.
  const start = useMemo(
    () => (ready ? (recallLocator(bookId) ?? ready.saved) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready?.doc, mode, settings.layout, bookId]
  )

  if (load.status === 'loading') {
    return (
      <div className="grid h-full place-items-center">
        <div className="w-64 text-center">
          <p className="mb-3 truncate text-sm text-muted">Opening {book.title}</p>
          <div className="h-0.5 bg-line">
            <div className="h-0.5 bg-accent transition-[width]" style={{ width: `${Math.max(4, load.progress * 100)}%` }} />
          </div>
        </div>
      </div>
    )
  }

  if (load.status === 'error') {
    return (
      <div className="grid h-full place-items-center p-8">
        <div className="max-w-md text-center">
          <h2 className="mb-2 text-lg font-medium">This book couldn't be opened</h2>
          <p className="mb-5 text-sm break-words text-muted">{load.message}</p>
          <div className="flex justify-center gap-2">
            <button type="button" onClick={() => useApp.getState().closeTab(bookId)} className="rounded-md border border-line px-3 py-1.5 hover:bg-surface">
              Close tab
            </button>
            {book.missing || /no longer at/.test(load.message) ? (
              <button type="button" onClick={() => void useApp.getState().removeBook(bookId)} className="rounded-md border border-line px-3 py-1.5 hover:bg-surface">
                Remove from library
              </button>
            ) : null}
          </div>
        </div>
      </div>
    )
  }

  const { doc } = load
  const readerProps = { doc, settings, initial: start, jump, onLocator: report }

  const selectEntry = (entry: TocEntry) => {
    setJump({ section: entry.section, anchor: entry.anchor, n: (jump?.n ?? 0) + 1 })
    useApp.setState({ tocOpen: false })
  }

  const where = (() => {
    if (doc.pdf) return `Page ${Math.min(doc.pdf.numPages, pos.section + 1)} of ${doc.pdf.numPages}`
    let title = ''
    for (const e of doc.toc) if (e.section <= pos.section) title = e.title
    return title
  })()

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {doc.notices.length > 0 && <div className="border-b border-line bg-surface px-4 py-2 text-[13px] text-muted">{doc.notices[0]}</div>}
      <div className="relative min-h-0 flex-1">
        {mode === 'layout' ? (
          <PdfLayoutView key="layout" doc={doc} dark={isDarkTheme(settings)} initial={start} jump={jump} onLocator={report} />
        ) : settings.layout === 'paged' ? (
          <PagedReader key="paged" {...readerProps} />
        ) : (
          <ScrollReader key="scroll" {...readerProps} />
        )}
        <TocPanel
          open={tocOpen}
          toc={doc.toc}
          currentSection={pos.section}
          onSelect={selectEntry}
          onClose={() => useApp.setState({ tocOpen: false })}
        />
      </div>
      <div className="flex h-7 items-center justify-between border-t border-line px-4 text-xs text-muted">
        <span className="truncate">{where}</span>
        <span className="pl-4 tabular-nums">{Math.round(pos.percent)}%</span>
      </div>
    </div>
  )
}
