// PII masking for audit metadata. Rule (see AGENTS.md > PII access): no raw
// phone / email / password / token ever lands in the audit log. Keep just
// enough to recognize a value, redact the middle — e.g. 62812XXXX123.

export function maskPhone(value: string | null | undefined): string | null {
  if (value == null) return null
  const digits = String(value).replace(/\D/g, '')
  if (digits.length === 0) return null
  if (digits.length < 7) return 'XXXX'
  return `${digits.slice(0, 4)}XXXX${digits.slice(-3)}`
}

export function maskEmail(value: string | null | undefined): string | null {
  if (value == null) return null
  const str = String(value)
  const at = str.indexOf('@')
  if (at <= 0) return 'XXX'
  const local = str.slice(0, at)
  const domain = str.slice(at + 1)
  const head = local.slice(0, Math.min(2, local.length))
  return `${head}${'X'.repeat(Math.max(1, local.length - head.length))}@${domain}`
}

// Fully redact (passwords, tokens, PIN, CVV — never recoverable).
export function redact(): string {
  return '[REDACTED]'
}

type Masker = (v: unknown) => string | null

// Short secret tokens matched on EXACT key equality, so they don't accidentally
// redact innocent keys (e.g. 'pin' must not match 'shipping').
const REDACT_EXACT = new Set(['pin', 'cvv', 'otp', 'pan'])

// Denylist matched as a SUBSTRING of the lower-cased key — only tokens long /
// specific enough to be safe as substrings (so 'phone' catches 'parentPhone').
const SUBSTRING_MASKERS: Array<[string, Masker]> = [
  ['password', () => redact()],
  ['passcode', () => redact()],
  ['secret', () => redact()],
  ['token', () => redact()],
  ['apikey', () => redact()],
  ['phone', (v) => maskPhone(v as string)],
  ['whatsapp', (v) => maskPhone(v as string)],
  ['email', (v) => maskEmail(v as string)],
]

function maskerFor(key: string): Masker | null {
  const lower = key.toLowerCase()
  if (REDACT_EXACT.has(lower)) return () => redact()
  for (const [needle, masker] of SUBSTRING_MASKERS) {
    if (lower.includes(needle)) return masker
  }
  return null
}

// Recursively mask PII inside an audit metadata object. `extraPiiKeys` forces
// masking (as a phone, the most common case) for keys the denylist misses.
export function maskMetadata(
  metadata: Record<string, unknown> | null | undefined,
  extraPiiKeys: string[] = [],
): Record<string, unknown> | null {
  if (metadata == null) return null
  const extra = new Set(extraPiiKeys.map((k) => k.toLowerCase()))
  return walk(metadata, extra) as Record<string, unknown>
}

function walk(value: unknown, extra: Set<string>, key?: string): unknown {
  if (Array.isArray(value)) return value.map((v) => walk(v, extra))
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = walk(v, extra, k)
    }
    return out
  }
  if (key !== undefined && (typeof value === 'string' || typeof value === 'number')) {
    const fallback: Masker | null = extra.has(key.toLowerCase())
      ? (v) => maskPhone(v as string)
      : null
    const masker = maskerFor(key) ?? fallback
    if (masker) return masker(value)
  }
  return value
}
