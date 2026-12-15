import { useMemo } from 'react'
import { useApp } from '@/store'

export function Welcome() {
  const books = useApp((s) => s.books)
  const pickAndAdd = useApp((s) => s.pickAndAdd)
  const openBook = useApp((s) => s.openBook)

  const recent = useMemo(
    () => books.filter((b) => b.lastOpenedAt && !b.missing).sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0)).slice(0, 5),
    [books]
  )

  return (
    <div className="grid h-full place-items-center p-8">
      <div className="w-full max-w-md">
        <h2 className="font-reading mb-2 text-3xl font-semibold tracking-tight">{recent.length ? 'Pick up where you left off' : 'Add a book to start reading'}</h2>
        <p className="mb-6 text-muted">PDF, EPUB, DOCX, plain text and Markdown. Everything stays on this computer.</p>

        {recent.length > 0 && (
          <ul className="mb-6 divide-y divide-line border-y border-line">
            {recent.map((b) => (
              <li key={b.id}>
                <button type="button" onClick={() => void openBook(b.id)} className="flex w-full items-baseline justify-between gap-4 py-2.5 text-left hover:text-accent">
                  <span className="truncate">{b.title}</span>
                  <span className="shrink-0 text-xs text-muted tabular-nums">{Math.round(b.percent)}%</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <button type="button" onClick={() => void pickAndAdd()} className="rounded-md bg-accent px-4 py-2 font-medium text-accent-fg hover:opacity-90">
          Add files
        </button>
        <span className="ml-3 text-[13px] text-muted">or drop them anywhere in this window</span>
      </div>
    </div>
  )
}
