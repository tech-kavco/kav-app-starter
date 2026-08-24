import { describe, expect, it } from 'bun:test'
import { generateKeyBetween } from './order-key'

// `reduce` walks consecutive pairs without ever indexing the array — plain
// `keys[i]` access would be `string | undefined` under
// noUncheckedIndexedAccess.
function assertStrictlyIncreasing(keys: string[]) {
  keys.reduce((prev, curr) => {
    expect(curr > prev).toBe(true)
    return curr
  })
}

function assertStrictlyDecreasing(keys: string[]) {
  keys.reduce((prev, curr) => {
    expect(curr < prev).toBe(true)
    return curr
  })
}

describe('generateKeyBetween', () => {
  it('returns a value strictly between two bounding keys', () => {
    const a = generateKeyBetween(null, null)
    const b = generateKeyBetween(a, null)
    const mid = generateKeyBetween(a, b)
    expect(a < mid).toBe(true)
    expect(mid < b).toBe(true)
  })

  it('rejects an out-of-order pair', () => {
    const a = generateKeyBetween(null, null)
    const b = generateKeyBetween(a, null)
    expect(() => generateKeyBetween(b, a)).toThrow()
  })

  it('repeated insertion at the head stays ordered and bounded in length', () => {
    let cursor: string | null = generateKeyBetween(null, null)
    const keys = [cursor]
    for (let i = 0; i < 100; i++) {
      cursor = generateKeyBetween(null, cursor)
      keys.push(cursor)
    }
    assertStrictlyDecreasing(keys)
    expect(new Set(keys).size).toBe(keys.length)
    // Sub-linear growth: 100 inserts should not need anywhere near 100 chars.
    expect(keys.at(-1)?.length).toBeLessThan(40)
  })

  it('repeated insertion at the tail stays ordered and bounded in length', () => {
    let cursor: string | null = generateKeyBetween(null, null)
    const keys = [cursor]
    for (let i = 0; i < 100; i++) {
      cursor = generateKeyBetween(cursor, null)
      keys.push(cursor)
    }
    assertStrictlyIncreasing(keys)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys.at(-1)?.length).toBeLessThan(40)
  })

  it('repeated insertion into the same gap stays ordered and bounded in length', () => {
    const lo = generateKeyBetween(null, null)
    const hi = generateKeyBetween(lo, null)
    let a = lo
    let b = hi
    const keys: string[] = []
    for (let i = 0; i < 100; i++) {
      const mid = generateKeyBetween(a, b)
      expect(mid > a).toBe(true)
      expect(mid < b).toBe(true)
      keys.push(mid)
      // Alternate which side we narrow to keep exercising both branches of
      // the shared-prefix logic rather than always converging toward `a`.
      if (i % 2 === 0) {
        a = mid
      } else {
        b = mid
      }
    }
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys.at(-1)?.length).toBeLessThan(30)
  })

  it('never returns a key ending in the minimum digit', () => {
    let cursor: string | null = null
    for (let i = 0; i < 50; i++) {
      cursor = generateKeyBetween(cursor, null)
      expect(cursor.endsWith('0')).toBe(false)
    }
  })
})
