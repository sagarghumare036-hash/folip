import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { RenderTask } from 'pdfjs-dist/types/src/display/api'
import type { Locator } from '@shared/types'
import type { ParsedDocument } from '@/parsers'
import type { Jump } from './Reader'

type Observe = (el: Element, cb: (visible: boolean) => void) => () => void

/** One page. Draws its canvas only while it is near the viewport, so a 1,000-page PDF costs a few pages of memory. */
const PdfPage = memo(function PdfPage({
  index,
  proxy,
  width,
  aspect,
  observe,
  dark
}: {
  index: number
  proxy: PDFDocumentProxy
  width: number
  aspect: number
  observe: Observe
  dark: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [visible, setVisible] = useState(false)
  const [pageAspect, setPageAspect] = useState<number | null>(null)

  useEffect(() => observe(box.current!, setVisible), [observe])

  useEffect(() => {
    const c = canvas.current
    if (!visible) {
      if (c) c.width = c.height = 0 // release the bitmap
      return
    }
    let cancelled = false
    let task: RenderTask | null = null
    void (async () => {
      const page = await proxy.getPage(index + 1)
      if (cancelled || !c) return
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: width / base.width })
      const dpr = window.devicePixelRatio || 1
      c.width = Math.floor(viewport.width * dpr)
      c.height = Math.floor(viewport.height * dpr)
      c.style.width = `${viewport.width}px`
      c.style.height = `${viewport.height}px`
      setPageAspect(viewport.height / viewport.width)
      task = page.render({ canvas: c, viewport, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] })
      try {
        await task.promise
      } catch {
        /* cancelled by scrolling away or resizing */
      }
    })()
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [visible, width, index, proxy])

  return (
    <div ref={box} data-page={index} className="mx-auto mb-4 bg-white shadow-sm" style={{ width, height: width * (pageAspect ?? aspect) }}>
      <canvas ref={canvas} className={dark ? 'pdf-dark' : undefined} />
    </div>
  )
})

function pageAtScroll(scroller: HTMLElement, pages: HTMLElement): number {
  const probe = scroller.getBoundingClientRect().top + scroller.clientHeight * 0.3
  const kids = pages.children
  let lo = 0
  let hi = kids.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (kids[mid].getBoundingClientRect().top <= probe) lo = mid
    else hi = mid - 1
  }
  return lo
}

export const PdfLayoutView = memo(function PdfLayoutView({
  doc,
  dark,
  initial,
  jump,
  onLocator
}: {
  doc: ParsedDocument
  dark: boolean
  initial: Locator | null
  jump: Jump | null
  onLocator: (locator: Locator, percent: number) => void
}) {
  const { proxy, numPages } = doc.pdf!
  const scroller = useRef<HTMLDivElement>(null)
  const pages = useRef<HTMLDivElement>(null)
  const startPage = useRef(initial?.pdfPage ?? initial?.section ?? 0)
  const restoring = useRef(true)
  const frame = useRef(0)
  const [width, setWidth] = useState(800)
  const [aspect, setAspect] = useState(Math.SQRT2)

  const registry = useRef(new Map<Element, (visible: boolean) => void>())
  const io = useRef<IntersectionObserver | null>(null)
  const observe = useCallback<Observe>((el, cb) => {
    io.current ??= new IntersectionObserver((entries) => entries.forEach((e) => registry.current.get(e.target)?.(e.isIntersecting)), {
      root: scroller.current,
      rootMargin: '800px 0px'
    })
    registry.current.set(el, cb)
    io.current.observe(el)
    return () => {
      registry.current.delete(el)
      io.current?.unobserve(el)
    }
  }, [])
  useEffect(
    () => () => {
      io.current?.disconnect()
      io.current = null
    },
    []
  )

  useEffect(() => {
    const el = scroller.current!
    const measure = () => setWidth(Math.max(320, Math.min(el.clientWidth - 48, 1000)))
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    let live = true
    void proxy.getPage(1).then((p) => {
      const v = p.getViewport({ scale: 1 })
      if (live) setAspect(v.height / v.width)
    })
    return () => {
      live = false
    }
  }, [proxy])

  const scrollToPage = useCallback((index: number) => {
    const el = scroller.current
    const target = pages.current?.children[Math.max(0, Math.min(numPages - 1, index))] as HTMLElement | undefined
    if (el && target) el.scrollTop += target.getBoundingClientRect().top - el.getBoundingClientRect().top - 16
  }, [numPages])

  // Land on the saved page, and keep correcting while real page sizes replace the estimate.
  useLayoutEffect(() => {
    if (restoring.current) scrollToPage(startPage.current)
  }, [width, aspect, scrollToPage])
  useEffect(() => {
    const el = scroller.current!
    const stop = () => (restoring.current = false)
    const settle = window.setTimeout(stop, 2500)
    for (const ev of ['wheel', 'keydown', 'pointerdown'] as const) el.addEventListener(ev, stop, { passive: true })
    el.focus({ preventScroll: true })
    return () => {
      window.clearTimeout(settle)
      cancelAnimationFrame(frame.current)
      for (const ev of ['wheel', 'keydown', 'pointerdown'] as const) el.removeEventListener(ev, stop)
    }
  }, [])

  useEffect(() => {
    if (!jump) return
    restoring.current = false
    scrollToPage(jump.section)
  }, [jump, scrollToPage])

  const onScroll = () => {
    if (restoring.current || frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      if (!scroller.current || !pages.current) return
      const p = pageAtScroll(scroller.current, pages.current)
      onLocator({ section: p, ratio: p / Math.max(1, numPages - 1), pdfPage: p }, ((p + 1) / numPages) * 100)
    })
  }

  return (
    <div ref={scroller} tabIndex={0} onScroll={onScroll} className="h-full overflow-y-auto bg-surface py-4 outline-none">
      <div ref={pages}>
        {Array.from({ length: numPages }, (_, i) => (
          <PdfPage key={i} index={i} proxy={proxy} width={width} aspect={aspect} observe={observe} dark={dark} />
        ))}
      </div>
    </div>
  )
})
