import { describe, expect, it } from 'bun:test'
import { pickResolution } from './resolve'

// Pure tests — see AGENTS.md > Module pattern. The repo-backed resolve*Id
// functions are exercised end-to-end by test/integration/mcp.int.test.ts.
describe('pickResolution', () => {
  it('resolves a single exact match', () => {
    const id = pickResolution('category', 'Groceries', [{ id: 'cat-1', label: 'Groceries' }], [])
    expect(id).toBe('cat-1')
  })

  it('throws listing candidates on multiple exact matches', () => {
    expect(() =>
      pickResolution(
        'category',
        'Gifts',
        [
          { id: 'cat-1', label: 'Gifts' },
          { id: 'cat-2', label: 'Gifts' },
        ],
        [],
      ),
    ).toThrow(/Ambiguous category "Gifts": Gifts \(cat-1\), Gifts \(cat-2\)/)
  })

  it('throws with no candidates when nothing matches, exact or fuzzy', () => {
    expect(() => pickResolution('account', 'Nonexistent', [], [])).toThrow(
      /No account found matching "Nonexistent"/,
    )
  })

  it('throws listing the nearest fuzzy matches when no exact match exists', () => {
    expect(() => pickResolution('person', 'Kha', [], [{ id: 'p-1', label: 'Khalila' }])).toThrow(
      /No exact person match for "Kha"\. Closest: Khalila \(p-1\)\./,
    )
  })

  it('caps fuzzy suggestions at 5', () => {
    const fuzzy = Array.from({ length: 8 }, (_, i) => ({ id: `p-${i}`, label: `Match ${i}` }))
    try {
      pickResolution('person', 'Match', [], fuzzy)
      throw new Error('expected pickResolution to throw')
    } catch (err) {
      const message = (err as Error).message
      expect(message.match(/Match \d/g)?.length).toBe(5)
    }
  })
})
