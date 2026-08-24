import { describe, expect, it } from 'bun:test'
import { keyFromFileUrl, urlFromKey } from './storage'

describe('storage · keyFromFileUrl', () => {
  it('round-trips a key built via urlFromKey (filename with spaces)', () => {
    const key = 'docs/user-1/abc-uuid-data dummy.xlsx'
    expect(keyFromFileUrl(urlFromKey(key))).toBe(key)
  })

  it('decodes percent-encoded segments', () => {
    expect(keyFromFileUrl('/api/files/docs%2Fu%2Fab-c%20d.xlsx')).toBe('docs/u/ab-c d.xlsx')
  })

  it('rejects a path-traversal key', () => {
    const fileUrl = `/api/files/${encodeURIComponent('../../etc/passwd')}`
    expect(() => keyFromFileUrl(fileUrl)).toThrow()
  })
})
