import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { BookFormat } from '@shared/types'

export interface TocEntry {
  id: string
  title: string
  /** 0 is top level. */
  level: number
  section: number
  /** Element id to scroll to inside the section. */
  anchor?: string
}

/** A chapter, a PDF page, or the whole of a short text. `html` is already sanitised. */
export interface DocSection {
  index: number
  html: string
}

export interface DocMeta {
  title?: string
  author?: string
  series?: string
  language?: string
  /** Real for PDFs, estimated from word count for reflowable formats. */
  pageCount?: number
}

export interface PdfHandle {
  proxy: PDFDocumentProxy
  numPages: number
  /** Almost no selectable text: the pages are images. */
  isScanned: boolean
}

export interface ParsedDocument {
  format: BookFormat
  meta: DocMeta
  sections: DocSection[]
  toc: TocEntry[]
  pdf?: PdfHandle
  /** Things the reader should tell the person about this file. */
  notices: string[]
  /** Release blob URLs, workers and anything else the parse holds on to. */
  dispose(): void
}

export type Progress = (fraction: number) => void
