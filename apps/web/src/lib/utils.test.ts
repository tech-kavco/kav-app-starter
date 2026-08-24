import { describe, expect, it } from 'bun:test'
import { cn, formatDate } from './utils'

describe('cn', () => {
  it('joins plain class strings', () => {
    expect(cn('a', 'b')).toBe('a b')
  })

  it('drops falsy values', () => {
    expect(cn('a', false && 'b', undefined, null, 'c')).toBe('a c')
  })

  it('resolves conflicting Tailwind utilities to the last one', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4')
  })

  it('keeps non-conflicting utilities from conditional objects', () => {
    expect(cn('text-sm', { 'font-bold': true, italic: false })).toBe('text-sm font-bold')
  })
})

describe('formatDate', () => {
  it('formats an ISO date string without a timezone shift', () => {
    expect(formatDate('2026-07-29')).toBe('29 Jul 2026')
  })

  it('returns the input unchanged when it cannot be parsed', () => {
    expect(formatDate('not-a-date')).toBe('not-a-date')
  })
})
