import { describe, expect, it } from 'bun:test'
import { maskEmail, maskMetadata, maskPhone, redact } from './mask'

// Pure tests for PII masking. The audit log must never store raw phone /
// email / secrets (see AGENTS.md > PII access).

describe('maskPhone', () => {
  it('keeps head and tail, redacts the middle', () => {
    expect(maskPhone('628123456789')).toBe('6281XXXX789')
  })
  it('normalizes formatting before masking', () => {
    expect(maskPhone('+62 812-3456-789')).toBe('6281XXXX789')
  })
  it('fully redacts very short values', () => {
    expect(maskPhone('123')).toBe('XXXX')
  })
  it('passes through null/empty', () => {
    expect(maskPhone(null)).toBeNull()
    expect(maskPhone('')).toBeNull()
  })
})

describe('maskEmail', () => {
  it('keeps two leading chars + domain', () => {
    expect(maskEmail('budi.santoso@example.com')).toBe('buXXXXXXXXXX@example.com')
  })
  it('handles malformed addresses defensively', () => {
    expect(maskEmail('not-an-email')).toBe('XXX')
  })
})

describe('maskMetadata', () => {
  it('masks PII keys by denylist, recursively', () => {
    const out = maskMetadata({
      reason: 'relocated',
      phone: '628123456789',
      contact: { contactPhone: '628999888777', name: 'Alex' },
      links: [{ email: 'a.b@x.com' }],
    })
    expect(out).toEqual({
      reason: 'relocated',
      phone: '6281XXXX789',
      contact: { contactPhone: '6289XXXX777', name: 'Alex' },
      links: [{ email: 'a.X@x.com' }],
    })
  })

  it('redacts secrets entirely', () => {
    const out = maskMetadata({ password: 'hunter2', apiToken: 'abc123' })
    expect(out).toEqual({ password: redact(), apiToken: redact() })
  })

  it('masks extra caller-declared PII fields as phone', () => {
    const out = maskMetadata({ emergencyContact: '628123456789' }, ['emergencyContact'])
    expect(out).toEqual({ emergencyContact: '6281XXXX789' })
  })

  it('returns null for null/undefined input', () => {
    expect(maskMetadata(null)).toBeNull()
    expect(maskMetadata(undefined)).toBeNull()
  })

  it('leaves non-PII scalars untouched', () => {
    const out = maskMetadata({ from: 'draft', to: 'published', count: 3 })
    expect(out).toEqual({ from: 'draft', to: 'published', count: 3 })
  })
})
