import { X } from 'lucide-react'
import type { TocEntry } from '@/parsers'
import { IconButton } from './ui'

export function TocPanel({
  open,
  toc,
  currentSection,
  onSelect,
  onClose
}: {
  open: boolean
  toc: TocEntry[]
  currentSection: number
  onSelect: (entry: TocEntry) => void
  onClose: () => void
}) {
  // The entry being read is the last one that starts at or before the current section.
  let current = -1
  toc.forEach((e, i) => {
    if (e.section <= currentSection) current = i
  })

  return (
    <aside
      inert={!open}
      aria-label="Contents"
      className={`absolute inset-y-0 left-0 z-10 flex w-80 max-w-[85%] flex-col border-r border-line bg-bg shadow-lg transition-transform duration-200 ${
        open ? 'translate-x-0' : '-translate-x-full'
      }`}
    >
      <div className="flex items-center justify-between border-b border-line py-2 pr-2 pl-4">
        <h2 className="text-sm font-medium">Contents</h2>
        <IconButton label="Close contents" onClick={onClose}>
          <X className="size-4" />
        </IconButton>
      </div>
      {toc.length === 0 ? (
        <p className="p-4 text-sm text-muted">This document has no table of contents.</p>
      ) : (
        <nav className="min-h-0 flex-1 overflow-y-auto py-1">
          {toc.map((entry, i) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => onSelect(entry)}
              aria-current={i === current ? 'location' : undefined}
              style={{ paddingLeft: 16 + entry.level * 16 }}
              className={`block w-full py-1.5 pr-4 text-left text-[13px] leading-snug hover:bg-surface ${
                i === current ? 'font-medium text-accent' : ''
              }`}
            >
              {entry.title}
            </button>
          ))}
        </nav>
      )}
    </aside>
  )
}
