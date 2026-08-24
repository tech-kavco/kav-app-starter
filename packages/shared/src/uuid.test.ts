import { describe, expect, it } from 'bun:test'
import { newUuid } from './uuid'

describe('newUuid', () => {
  it('returns a v4 UUID', () => {
    expect(newUuid()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    )
  })

  it('returns a different value on every call', () => {
    expect(newUuid()).not.toBe(newUuid())
  })
})
