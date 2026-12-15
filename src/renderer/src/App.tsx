import { useEffect, useMemo } from 'react'
import { applyTheme } from '@/lib/theme'
import { useApp } from '@/store'
import { ReaderPane } from '@/components/ReaderPane'
import { SettingsDrawer } from '@/components/SettingsDrawer'
import { Sidebar } from '@/components/Sidebar'
import { TabBar } from '@/components/TabBar'
import { Welcome } from '@/components/Welcome'

export default function App() {
  const ready = useApp((s) => s.ready)
  const books = useApp((s) => s.books)
  const activeId = useApp((s) => s.activeId)
  const sidebarOpen = useApp((s) => s.sidebarOpen)
  const dragging = useApp((s) => s.dragging)
  const toast = useApp((s) => s.toast)
  const theme = useApp((s) => s.settings.theme)
  const customBackground = useApp((s) => s.settings.customBackground)
  const customText = useApp((s) => s.settings.customText)

  useEffect(() => void useApp.getState().init(), [])

  useEffect(() => applyTheme(useApp.getState().settings), [theme, customBackground, customText])

  // Dropping files anywhere adds them.
  useEffect(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      useApp.setState({ dragging: true })
    }
    const leave = (e: DragEvent) => {
      if (e.relatedTarget === null) useApp.setState({ dragging: false })
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      useApp.setState({ dragging: false })
      const paths = Array.from(e.dataTransfer!.files).map((f) => window.api.pathForFile(f)).filter(Boolean)
      void useApp.getState().addPaths(paths)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useApp.getState()
      const mod = e.ctrlKey || e.metaKey
      if (e.key === 'Escape') {
        if (s.settingsOpen || s.tocOpen) useApp.setState({ settingsOpen: false, tocOpen: false })
      } else if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        void s.pickAndAdd()
      } else if (mod && e.key.toLowerCase() === 'w' && s.activeId !== null) {
        e.preventDefault()
        s.closeTab(s.activeId)
      } else if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        useApp.setState({ sidebarOpen: !s.sidebarOpen })
      } else if (mod && e.key === ',') {
        e.preventDefault()
        useApp.setState({ settingsOpen: !s.settingsOpen })
      } else if (mod && (e.key === 'Tab' || e.key === 'PageDown' || e.key === 'PageUp') && s.tabs.length > 1 && s.activeId !== null) {
        e.preventDefault()
        const back = e.key === 'PageUp' || (e.key === 'Tab' && e.shiftKey)
        const i = s.tabs.indexOf(s.activeId)
        s.activate(s.tabs[(i + (back ? -1 : 1) + s.tabs.length) % s.tabs.length])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const active = useMemo(() => books.find((b) => b.id === activeId) ?? null, [books, activeId])

  if (!ready) return null

  return (
    <div className="flex h-full">
      {sidebarOpen && <Sidebar />}
      <main className="relative flex min-w-0 flex-1 flex-col">
        <TabBar />
        <div className="relative min-h-0 flex-1">
          {active ? <ReaderPane key={active.id} book={active} /> : <Welcome />}
          <SettingsDrawer />
        </div>
      </main>

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-bg/80">
          <p className="rounded-md border-2 border-dashed border-accent px-8 py-6 text-lg">Drop files to add them to your library</p>
        </div>
      )}

      {toast && (
        <div role="status" className={`fixed bottom-10 left-1/2 z-50 max-w-lg -translate-x-1/2 rounded-md border px-4 py-2.5 text-[13px] shadow-lg ${toast.tone === 'error' ? 'border-red-500/60 bg-bg text-fg' : 'border-line bg-bg'}`}>
          {toast.text}
        </div>
      )}
    </div>
  )
}
