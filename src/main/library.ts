import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import type { AddFilesResult } from '@shared/ipc'
import { FORMAT_BY_EXTENSION } from '@shared/types'
import type { Repo } from './db/repo'

async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer)
  return hash.digest('hex')
}

function titleFromFilename(path: string): string {
  const name = basename(path, extname(path)).replace(/_+/g, ' ').replace(/\s+/g, ' ').trim()
  return name || basename(path)
}

/** Adds files to the library. Identical content is never added twice, wherever the copies live. */
export async function addFiles(repo: Repo, paths: string[]): Promise<AddFilesResult> {
  const result: AddFilesResult = { added: [], duplicates: [], failed: [] }

  for (const path of new Set(paths)) {
    try {
      const ext = extname(path).slice(1).toLowerCase()
      const format = FORMAT_BY_EXTENSION[ext]
      if (!format) throw new Error(`${ext ? `.${ext}` : 'This'} files can't be opened yet`)
      const info = await stat(path)
      if (!info.isFile()) throw new Error('Not a file')

      const hash = await hashFile(path)
      const same = repo.findByHash(hash)
      if (same) {
        // Same content: if the known copy has moved or vanished, follow the file to its new home.
        if (same.path !== path && !existsSync(same.path)) repo.updateFile(same.id, { path })
        result.duplicates.push(repo.getBook(same.id)!)
        continue
      }

      const known = repo.findByPath(path)
      if (known) {
        // Same place, new content (the file was edited): keep progress and metadata, refresh the fingerprint.
        repo.updateFile(known.id, { hash, sizeBytes: info.size })
        result.added.push(repo.getBook(known.id)!)
        continue
      }

      const id = repo.insertBook({ path, hash, title: titleFromFilename(path), format, sizeBytes: info.size })
      result.added.push(repo.getBook(id)!)
    } catch (err) {
      result.failed.push({ path, error: err instanceof Error ? err.message : String(err) })
    }
  }
  return result
}
