export type BookFormat = 'pdf' | 'epub' | 'docx' | 'txt' | 'md'

/** File extension (lower case, no dot) -> format. The single source of truth for what can be added. */
export const FORMAT_BY_EXTENSION: Record<string, BookFormat> = {
  pdf: 'pdf',
  epub: 'epub',
  docx: 'docx',
  txt: 'txt',
  md: 'md',
  markdown: 'md'
}

export type ReadingStatus = 'none' | 'reading' | 'to-read' | 'read'

export interface Book {
  id: number
  path: string
  title: string
  author: string | null
  series: string | null
  format: BookFormat
  sizeBytes: number
  pageCount: number | null
  status: ReadingStatus
  favorite: boolean
  addedAt: number
  lastOpenedAt: number | null
  /** 0-100 */
  percent: number
  /** The file is no longer at `path`. */
  missing: boolean
}

/** Where the reader is inside a document. Sections are the parser's units (chapters, pages, one for plain text). */
export interface Locator {
  section: number
  /** Position across the whole document, 0-1. */
  ratio: number
  /** PDF original-layout mode only: zero-based page. */
  pdfPage?: number
}

/** Where audio playback is inside a document (written by the TTS engine). */
export interface AudioPosition {
  section: number
  sentence: number
}

export interface ReadingProgress {
  locator: Locator
  /** 0-100 */
  percent: number
  /** Omit to leave the stored audio position untouched. */
  audio?: AudioPosition | null
}

export type ThemeId = 'day' | 'sepia' | 'night' | 'amoled' | 'custom'
export type FontKey = 'literata' | 'georgia' | 'sans' | 'mono'

export interface ReaderSettings {
  theme: ThemeId
  customBackground: string
  customText: string
  fontFamily: FontKey
  /** px */
  fontSize: number
  lineHeight: number
  /** em, space after each paragraph */
  paragraphSpacing: number
  /** px, width of the text column */
  marginWidth: number
  textAlign: 'left' | 'justify'
  layout: 'scroll' | 'paged'
  pdfMode: 'reflow' | 'layout'
}

export const DEFAULT_SETTINGS: ReaderSettings = {
  theme: 'day',
  customBackground: '#1e2a24',
  customText: '#e3ead8',
  fontFamily: 'literata',
  fontSize: 19,
  lineHeight: 1.6,
  paragraphSpacing: 0.9,
  marginWidth: 720,
  textAlign: 'left',
  layout: 'scroll',
  pdfMode: 'reflow'
}
