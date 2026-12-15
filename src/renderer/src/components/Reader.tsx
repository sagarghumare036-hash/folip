import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Locator, ReaderSettings } from '@shared/types'
import type { DocSection, ParsedDocument } from '@/parsers'
import { proseVars } from '@/lib/theme'

/** A request to move somewhere. `n` makes repeated jumps to the same place distinct. */
export interface Jump {
  section: number
  anchor?: string
  n: number
}

export interface ReaderProps {
  doc: ParsedDocument
  settings: ReaderSettings
  initial: Locator | null
  jump: Jump | null
  onLocator: (locator: Locator, percent: number) => void
}

const typographyKey = (s: ReaderSettings) =>
  [s.fontFamily, s.fontSize, s.lineHeight, s.paragraphSpacing, s.marginWidth, s.textAlign].join('|')

/** Memoised on `sections`, so React never rewrites the DOM underneath later features (highlights, TTS). */
const ProseSections = memo(function ProseSections({ sections }: { sections: DocSection[] }) {
  return (
    <>
      {sections.map((s) => (
        <section key={s.index} data-section={s.index} dangerouslySetInnerHTML={{ __html: s.html }} />
      ))}
    </>
  )
})

function onProseClick(e: MouseEvent, goTo: (section: number, anchor?: string) => void): void {
  const link = (e.target as HTMLElement).closest('a')
  if (!link) return
  e.preventDefault()
  if (link.dataset.section !== undefined) goTo(Number(link.dataset.section), link.dataset.anchor)
  else {
    const href = link.getAttribute('href')
    if (href && /^(https?:|mailto:)/i.test(href)) void window.api.openExternal(href)
  }
}

function findTarget(root: HTMLElement, section: number, anchor?: string): HTMLElement | null {
  return (
    (anchor ? root.querySelector<HTMLElement>(`#${CSS.escape(anchor)}`) : null) ??
    root.querySelector<HTMLElement>(`[data-section="${section}"]`)
  )
}

/* ------------------------------------------------------------------ continuous scroll */

function sectionAtScroll(scroller: HTMLElement, article: HTMLElement): number {
  const probe = scroller.getBoundingClientRect().top + 48
  const kids = article.children
  let lo = 0
  let hi = kids.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (kids[mid].getBoundingClientRect().top <= probe) lo = mid
    else hi = mid - 1
  }
  return Number((kids[lo] as HTMLElement | undefined)?.dataset.section ?? 0)
}

export const ScrollReader = memo(function ScrollReader({ doc, settings, initial, jump, onLocator }: ReaderProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const article = useRef<HTMLElement>(null)
  const ratio = useRef(initial?.ratio ?? 0)
  const restoring = useRef(true)
  const frame = useRef(0)

  const apply = useCallback((r: number) => {
    const el = scroller.current
    if (el) el.scrollTop = r * Math.max(0, el.scrollHeight - el.clientHeight)
  }, [])

  const goTo = useCallback((section: number, anchor?: string) => {
    if (!article.current) return
    restoring.current = false
    findTarget(article.current, section, anchor)?.scrollIntoView({ block: 'start' })
  }, [])

  // Restore the saved position, then keep correcting while images and fonts settle, until the reader takes over.
  useLayoutEffect(() => {
    const el = scroller.current!
    restoring.current = true
    apply(ratio.current)
    const stop = () => (restoring.current = false)
    const reapply = () => restoring.current && apply(ratio.current)
    const settle = window.setTimeout(stop, 1500)
    el.addEventListener('load', reapply, true)
    for (const ev of ['wheel', 'keydown', 'pointerdown'] as const) el.addEventListener(ev, stop, { passive: true })
    el.focus({ preventScroll: true })
    return () => {
      window.clearTimeout(settle)
      cancelAnimationFrame(frame.current)
      frame.current = 0
      el.removeEventListener('load', reapply, true)
      for (const ev of ['wheel', 'keydown', 'pointerdown'] as const) el.removeEventListener(ev, stop)
    }
  }, [doc, apply])

  // Changing type size reflows the text; stay at the same place in it.
  const key = typographyKey(settings)
  useLayoutEffect(() => apply(ratio.current), [key, apply])

  useEffect(() => {
    if (jump) goTo(jump.section, jump.anchor)
  }, [jump, goTo])

  const onScroll = () => {
    if (restoring.current || frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      const el = scroller.current
      if (!el || !article.current) return
      const r = Math.min(1, el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight))
      ratio.current = r
      onLocator({ section: sectionAtScroll(el, article.current), ratio: r }, r * 100)
    })
  }

  return (
    <div ref={scroller} tabIndex={0} onScroll={onScroll} className="h-full overflow-y-auto outline-none">
      <article
        ref={article}
        lang={doc.meta.language ?? 'en'}
        data-format={doc.format}
        onClick={(e) => onProseClick(e, goTo)}
        className="reader-prose mx-auto px-8 pt-14 pb-32"
        style={{ ...proseVars(settings), maxWidth: settings.marginWidth + 64 }}
      >
        <ProseSections sections={doc.sections} />
      </article>
    </div>
  )
})

/* ------------------------------------------------------------------ paginated */

const GAP = 72

function sectionAtOffset(article: HTMLElement, x: number): number {
  const kids = article.children
  let lo = 0
  let hi = kids.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if ((kids[mid] as HTMLElement).offsetLeft <= x + 1) lo = mid
    else hi = mid - 1
  }
  return Number((kids[lo] as HTMLElement | undefined)?.dataset.section ?? 0)
}

export const PagedReader = memo(function PagedReader({ doc, settings, initial, jump, onLocator }: ReaderProps) {
  const outer = useRef<HTMLDivElement>(null)
  const clip = useRef<HTMLDivElement>(null)
  const article = useRef<HTMLElement>(null)
  const ratio = useRef(initial?.ratio ?? 0)
  const lastWheel = useRef(0)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [page, setPage] = useState(0)
  const [count, setCount] = useState(1)

  const pageW = Math.max(280, Math.min(settings.marginWidth, box.w - 160))
  const pageH = Math.max(240, box.h - 96)
  const stride = pageW + GAP

  useEffect(() => {
    const el = outer.current!
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    el.focus({ preventScroll: true })
    return () => ro.disconnect()
  }, [])

  // Count pages and land on the one that holds our position. Re-run whenever the layout can have changed.
  const key = typographyKey(settings)
  const layout = useCallback(() => {
    const c = clip.current
    if (!c || box.w === 0) return
    const total = Math.max(1, Math.round((c.scrollWidth + GAP) / stride))
    const p = Math.min(total - 1, Math.floor(ratio.current * total))
    c.scrollLeft = p * stride
    setCount(total)
    setPage(p)
  }, [box.w, stride])
  useLayoutEffect(layout, [layout, doc, key, pageH])

  useEffect(() => {
    const c = clip.current!
    let raf = 0
    const later = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(layout)
    }
    c.addEventListener('load', later, true) // images arriving change the page count
    return () => {
      cancelAnimationFrame(raf)
      c.removeEventListener('load', later, true)
    }
  }, [layout])

  const goPage = useCallback(
    (target: number) => {
      const c = clip.current
      if (!c || !article.current) return
      const next = Math.max(0, Math.min(count - 1, target))
      c.scrollLeft = next * stride
      setPage(next)
      ratio.current = next / count
      onLocator({ section: sectionAtOffset(article.current, next * stride), ratio: next / count }, ((next + 1) / count) * 100)
    },
    [count, stride, onLocator]
  )

  const goTo = useCallback(
    (section: number, anchor?: string) => {
      if (!article.current) return
      const target = findTarget(article.current, section, anchor)
      if (target) goPage(Math.floor((target.offsetLeft + 1) / stride))
    },
    [goPage, stride]
  )

  useEffect(() => {
    if (jump) goTo(jump.section, jump.anchor)
  }, [jump, goTo])

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) goPage(page + 1)
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) goPage(page - 1)
    else if (e.key === 'Home') goPage(0)
    else if (e.key === 'End') goPage(count - 1)
    else return
    e.preventDefault()
  }

  const onWheel = (e: React.WheelEvent) => {
    const now = performance.now()
    if (Math.abs(e.deltaY) < 8 || now - lastWheel.current < 280) return
    lastWheel.current = now
    goPage(page + (e.deltaY > 0 ? 1 : -1))
  }

  const arrow = 'absolute top-1/2 -translate-y-1/2 rounded-full p-3 text-muted transition-opacity hover:text-fg disabled:opacity-0'
  return (
    <div ref={outer} tabIndex={0} onKeyDown={onKeyDown} onWheel={onWheel} className="relative flex h-full items-center justify-center outline-none">
      <button type="button" aria-label="Previous page" disabled={page === 0} onClick={() => goPage(page - 1)} className={`${arrow} left-3`}>
        <ChevronLeft className="size-6" />
      </button>
      <div ref={clip} style={{ width: pageW, height: pageH, overflow: 'hidden' }}>
        <article
          ref={article}
          lang={doc.meta.language ?? 'en'}
          data-format={doc.format}
          onClick={(e) => onProseClick(e, goTo)}
          className="reader-prose paged relative"
          style={{
            ...proseVars(settings),
            '--page-h': `${pageH}px`,
            width: pageW,
            height: pageH,
            columnWidth: pageW,
            columnGap: GAP,
            columnFill: 'auto'
          } as React.CSSProperties}
        >
          <ProseSections sections={doc.sections} />
        </article>
      </div>
      <button type="button" aria-label="Next page" disabled={page >= count - 1} onClick={() => goPage(page + 1)} className={`${arrow} right-3`}>
        <ChevronRight className="size-6" />
      </button>
      <div className="pointer-events-none absolute bottom-3 text-xs text-muted tabular-nums">
        {page + 1} of {count}
      </div>
    </div>
  )
})
