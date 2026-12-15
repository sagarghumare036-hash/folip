import { useMemo } from 'react'
import { List, PanelLeft, Type, X } from 'lucide-react'
import { useApp } from '@/store'
import { IconButton, Segmented } from './ui'

export function TabBar() {
  const books = useApp((s) => s.books)
  const tabs = useApp((s) => s.tabs)
  const activeId = useApp((s) => s.activeId)
  const sidebarOpen = useApp((s) => s.sidebarOpen)
  const settingsOpen = useApp((s) => s.settingsOpen)
  const tocOpen = useApp((s) => s.tocOpen)
  const pdfMode = useApp((s) => s.settings.pdfMode)
  const { activate, closeTab, setSettings } = useApp.getState()

  const byId = useMemo(() => new Map(books.map((b) => [b.id, b])), [books])
  const active = activeId === null ? null : byId.get(activeId)

  return (
    <div className="flex h-11 shrink-0 items-stretch border-b border-line">
      <div className="flex items-center px-2">
        <IconButton label={sidebarOpen ? 'Hide library' : 'Show library'} active={sidebarOpen} onClick={() => useApp.setState({ sidebarOpen: !sidebarOpen })}>
          <PanelLeft className="size-4" />
        </IconButton>
      </div>

      <div role="tablist" aria-label="Open books" className="flex min-w-0 flex-1 items-stretch overflow-x-auto">
        {tabs.map((id) => {
          const book = byId.get(id)
          if (!book) return null
          const isActive = id === activeId
          return (
            <div
              key={id}
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => activate(id)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && activate(id)}
              onAuxClick={(e) => e.button === 1 && closeTab(id)}
              className={`group relative flex max-w-60 min-w-28 items-center gap-1 border-r border-line pr-1 pl-3 text-[13px] ${isActive ? 'bg-surface' : 'text-muted hover:bg-surface hover:text-fg'}`}
            >
              <span className="truncate">{book.title}</span>
              <button
                type="button"
                aria-label={`Close ${book.title}`}
                onClick={(e) => {
                  e.stopPropagation()
                  closeTab(id)
                }}
                className={`ml-auto grid size-5 shrink-0 place-items-center rounded hover:bg-line ${isActive ? '' : 'opacity-0 group-hover:opacity-100'}`}
              >
                <X className="size-3" />
              </button>
              {isActive && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-line"><span className="block h-0.5 bg-accent" style={{ width: `${book.percent}%` }} /></span>}
            </div>
          )
        })}
      </div>

      <div className="flex items-center gap-1 px-2">
        {active?.format === 'pdf' && (
          <Segmented
            label="PDF view"
            value={pdfMode}
            onChange={(v) => setSettings({ pdfMode: v })}
            options={[
              { value: 'reflow', label: 'Reflow' },
              { value: 'layout', label: 'Original' }
            ]}
          />
        )}
        <IconButton label="Contents" active={tocOpen} disabled={!active} onClick={() => useApp.setState({ tocOpen: !tocOpen })}>
          <List className="size-4" />
        </IconButton>
        <IconButton label="Reading settings" active={settingsOpen} onClick={() => useApp.setState({ settingsOpen: !settingsOpen })}>
          <Type className="size-4" />
        </IconButton>
      </div>
    </div>
  )
}
