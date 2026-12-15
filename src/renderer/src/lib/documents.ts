import type { Book, Locator } from '@shared/types'
import { parseDocument, type ParsedDocument } from '@/parsers'

const documents = new Map<number, Promise<ParsedDocument>>()
const locators = new Map<number, Locator>()

/** Parse a book once per session; switching tabs reuses the result. */
export function loadDocument(book: Pick<Book, 'id' | 'format'>, onProgress?: (fraction: number) => void): Promise<ParsedDocument> {
  let doc = documents.get(book.id)
  if (!doc) {
    doc = window.api.readBookFile(book.id).then((bytes) => parseDocument(book.format, bytes, onProgress))
    doc.catch(() => documents.delete(book.id))
    documents.set(book.id, doc)
  }
  return doc
}

export function releaseDocument(id: number): void {
  const doc = documents.get(id)
  documents.delete(id)
  locators.delete(id)
  void doc?.then((d) => d.dispose(), () => undefined)
}

/** The freshest position in this session, ahead of whatever has reached the database. */
export function rememberLocator(id: number, locator: Locator): void {
  locators.set(id, locator)
}
export function recallLocator(id: number): Locator | null {
  return locators.get(id) ?? null
}
