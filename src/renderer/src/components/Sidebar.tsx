import { useEffect, useMemo, useState } from 'react'
import { Check, Ellipsis, Plus, Search, Star } from 'lucide-react'
import type { Book, ReadingStatus } from '@shared/types'
import { useApp, type Shelf } from '@/store'

const SHELVES: { id: Shelf; label: string }[] = [
  { id: 'all', label: 'All books' },
  { id: 'reading', label: 'Reading now' },
  { id: 'to-read', label: 'To read' },
  { id: 'read', label: 'Have read' },
  { id: 'favorites', label: 'Favorites' }
]

const inShelf = (b: Book, shelf: Shelf) => (shelf === 'all' ? true : shelf === 'favorites' ? b.favorite : b.status === shelf)

const STATUS_CHOICES: { status: ReadingStatus; label: string }[] = [
  { status: 'reading', label: 'Reading now' },
  { status: 'to-read', label: 'To read' },
  { status: 'read', label: 'Have read' },
  { status: 'none', label: 'No shelf' }
]

function BookRow({ book, active }: { book: Book; active: boolean }) {
  const [menu, setMenu] = useState(false)

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(false)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [menu])

  const { openBook, patchBook, removeBook } = useApp.getState()
  const remove = () => {
    if (window.confirm(`Remove “${book.title}” from your library?\n\nThe file itself is not deleted.`)) void removeBook(book.id)
  }

  return (
    <li className={`group relative border-l-2 ${active ? 'border-accent bg-surface' : 'border-transparent hover:bg-surface'}`}>
      <button type="button" onClick={() => void openBook(book.id)} className="block w-full px-3 py-2.5 pr-14 text-left">
        <span className="line-clamp-2 text-[13px] leading-snug font-medium">{book.title}</span>
        <span className="mt-0.5 flex items-center gap-2 text-xs text-muted">
          <span className="truncate">{book.missing ? 'File not found' : (book.author ?? '\u00a0')}</span>
          <span className="shrink-0 rounded border border-line px-1 leading-4">{book.format}</span>
        </span>
        {book.percent > 0 && (
          <span className="mt-2 block h-px bg-line" aria-label={`${Math.round(book.percent)}% read`}>
            <span className="block h-px bg-accent" style={{ width: `${book.percent}%` }} />
          </span>
        )}
      </button>

      <div className="absolute top-1.5 right-1 flex items-center">
        <button
          type="button"
          aria-label={book.favorite ? 'Remove from favorites' : 'Add to favorites'}
          aria-pressed={book.favorite}
          onClick={() => void patchBook(book.id, { favorite: !book.favorite })}
          className={`grid size-6 place-items-center rounded text-muted hover:text-fg ${book.favorite ? '' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}`}
        >
          <Star className={`size-3.5 ${book.favorite ? 'fill-accent text-accent' : ''}`} />
        </button>
        <button
          type="button"
          aria-label={`Options for ${book.title}`}
          aria-expanded={menu}
          onClick={() => setMenu((m) => !m)}
          className="grid size-6 place-items-center rounded text-muted opacity-0 group-hover:opacity-100 hover:text-fg focus-visible:opacity-100"
        >
          <Ellipsis className="size-4" />
        </button>
      </div>

      {menu && (
        <div role="menu" onPointerDown={(e) => e.stopPropagation()} className="absolute top-8 right-2 z-20 w-44 rounded-md border border-line bg-bg py-1 text-[13px] shadow-lg">
          {STATUS_CHOICES.map((c) => (
            <button
              key={c.status}
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(false)
                void patchBook(book.id, { status: c.status })
              }}
              className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-surface"
            >
              {c.label}
              {book.status === c.status && <Check className="size-3.5 text-accent" />}
            </button>
          ))}
          <div className="my-1 border-t border-line" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenu(false)
              remove()
            }}
            className="block w-full px-3 py-1.5 text-left hover:bg-surface"
          >
            Remove from library
          </button>
        </div>
      )}
    </li>
  )
}

export function Sidebar() {
  const books = useApp((s) => s.books)
  const shelf = useApp((s) => s.shelf)
  const query = useApp((s) => s.query)
  const activeId = useApp((s) => s.activeId)
  const pickAndAdd = useApp((s) => s.pickAndAdd)

  const counts = useMemo(() => {
    const c: Record<Shelf, number> = { all: books.length, reading: 0, 'to-read': 0, read: 0, favorites: 0 }
    for (const b of books) {
      if (b.status !== 'none') c[b.status]++
      if (b.favorite) c.favorites++
    }
    return c
  }, [books])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return books.filter((b) => inShelf(b, shelf) && (!q || `${b.title} ${b.author ?? ''}`.toLowerCase().includes(q)))
  }, [books, shelf, query])

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-line bg-bg">
      <div className="flex items-center justify-between px-4 pt-4 pb-3">
        <h1 className="font-reading text-lg font-semibold tracking-tight">Folio</h1>
        <button
          type="button"
          onClick={() => void pickAndAdd()}
          className="flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-1.5 text-[13px] font-medium text-accent-fg hover:opacity-90"
        >
          <Plus className="size-3.5" /> Add files
        </button>
      </div>

      <div className="px-3 pb-2">
        <label className="flex items-center gap-2 rounded-md border border-line px-2.5 py-1.5 focus-within:border-accent">
          <Search className="size-3.5 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => useApp.setState({ query: e.target.value })}
            placeholder="Search title or author"
            aria-label="Search library"
            className="w-full bg-transparent text-[13px] outline-none placeholder:text-muted"
          />
        </label>
      </div>

      <nav aria-label="Shelves" className="px-2 pb-2">
        {SHELVES.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-current={shelf === s.id ? 'true' : undefined}
            onClick={() => useApp.setState({ shelf: s.id })}
            className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-[13px] ${shelf === s.id ? 'bg-surface font-medium' : 'text-muted hover:bg-surface hover:text-fg'}`}
          >
            {s.label}
            <span className="tabular-nums">{counts[s.id]}</span>
          </button>
        ))}
      </nav>

      <ul className="min-h-0 flex-1 overflow-y-auto border-t border-line">
        {visible.map((b) => (
          <BookRow key={b.id} book={b} active={b.id === activeId} />
        ))}
        {visible.length === 0 && (
          <li className="px-4 py-6 text-[13px] text-muted">
            {books.length === 0 ? 'Your library is empty. Add files or drop them anywhere in this window.' : query ? `Nothing matches “${query}”.` : 'No books on this shelf yet.'}
          </li>
        )}
      </ul>
    </aside>
  )
}
