import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PdfAssetUrls } from './pdf'

let configured = false

/** The only module that touches pdf.js's worker and asset URLs, so the parser itself stays testable. */
export function loadPdfjs(): { pdfjs: typeof pdfjs; assets: PdfAssetUrls } {
  if (!configured) {
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
    configured = true
  }
  const dir = (name: string) => new URL(`pdfjs/${name}/`, document.baseURI).href
  return {
    pdfjs,
    assets: { cMapUrl: dir('cmaps'), standardFontDataUrl: dir('standard_fonts'), wasmUrl: dir('wasm') }
  }
}
