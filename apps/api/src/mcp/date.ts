import { ApiErrors } from '@app/core-http'

// Accepts a bare date ("2026-08-20") or a full ISO timestamp and normalizes
// to a full ISO string — task/project tools tell the model "ISO 8601 date or
// datetime" rather than forcing the stricter RFC3339-with-time the
// underlying columns actually store, since a model reasoning about "next
// Friday" naturally lands on a bare date.
export function toIso(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw ApiErrors.badRequest(`Invalid date "${value}" — use YYYY-MM-DD or a full ISO timestamp.`)
  }
  return date.toISOString()
}
