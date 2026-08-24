import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

// Thin storage abstraction. Cold-start: local disk under STORAGE_ROOT (default
// "./var/storage"); switch to S3/GCS by replacing this module's exports with a
// compatible impl. URLs returned by `urlFromKey` resolve to the API itself
// under the app's universal /api prefix (a route like `/api/files/:key`,
// mounted inside the same Hono instance as every other route — see
// AGENTS.md), gated by whatever auth + object-level check the app wires up.

export interface Storage {
  /** Persist a buffer under a key path; returns the public-API URL for download. */
  upload(buffer: Buffer, key: string, contentType?: string): Promise<{ url: string }>
  /** Resolve a stored key to an absolute disk path (local impl only). */
  resolvePath(key: string): string
  /** Remove a stored object. Idempotent: a missing object is not an error. */
  delete(key: string): Promise<void>
}

const STORAGE_ROOT = process.env.STORAGE_ROOT
  ? resolve(process.env.STORAGE_ROOT)
  : resolve(process.cwd(), 'var/storage')

function ensureDir(dir: string): void {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
}

/**
 * URL form under which a stored key is served (`/api/files/<encoded-key>`) —
 * inverse of `keyFromFileUrl`.
 */
export function urlFromKey(key: string): string {
  return `/api/files/${encodeURIComponent(key)}`
}

export const storage: Storage = {
  async upload(buffer, key) {
    const fullPath = join(STORAGE_ROOT, key)
    ensureDir(join(fullPath, '..'))
    writeFileSync(fullPath, buffer)
    return { url: urlFromKey(key) }
  },
  resolvePath(key) {
    return join(STORAGE_ROOT, key)
  },
  async delete(key) {
    // force:true → no throw if the file is already gone (ENOENT). Other
    // errors (e.g. permission) still propagate to the caller to log.
    rmSync(join(STORAGE_ROOT, key), { force: true })
  },
}

/**
 * Inverse of the URL form produced by `storage.upload`
 * (`/api/files/<encoded-key>`). Rejects keys containing `..` (path-traversal
 * guard) — apply the same check on the serving route.
 */
export function keyFromFileUrl(fileUrl: string): string {
  const key = decodeURIComponent(fileUrl.replace(/^\/api\/files\//, ''))
  if (key.includes('..')) throw new Error(`Unsafe storage key derived from fileUrl: ${fileUrl}`)
  return key
}
