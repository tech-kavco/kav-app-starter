// Fractional indexing for manually-ordered lists (drag-and-drop columns).
// See docs/plans/task-module.md §2.6 / §3.1.
//
// Keys are base-62 strings compared with plain string ordering. Dropping a
// card between two neighbours means generating a key that string-sorts
// between their keys — no rewrite of the rest of the column.
//
// This is a from-scratch, minimal implementation of the well-known
// "fractional indexing" midpoint algorithm (as used by Figma/Replicache-style
// order keys), without that algorithm's order-of-magnitude integer-part
// optimization: repeatedly inserting at the same extreme (always-head or
// always-tail) grows the key by roughly one character every few insertions
// instead of staying O(1). That's a deliberate simplification — this app's
// columns hold tens of tasks, not millions of ordered rows.

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
// .charAt() (unlike bracket indexing) always returns `string`, never
// `string | undefined`, which keeps this file clean under
// noUncheckedIndexedAccess without needing non-null assertions.
const ZERO = DIGITS.charAt(0)

// Returns a string that string-sorts strictly between `a` and `b`.
// `a === ''` means "no lower bound"; `b === undefined` means "no upper
// bound". Never returns a key ending in the minimum digit — a trailing
// minimum digit adds no value (it sorts identically to the string without
// it) and would make the "no common prefix left" base case ambiguous.
function midpoint(a: string, b: string | undefined): string {
  if (b !== undefined && a >= b) {
    throw new Error(`order-key: "${a}" is not before "${b}"`)
  }
  if (a.endsWith(ZERO) || b?.endsWith(ZERO)) {
    throw new Error('order-key: keys must not end in the minimum digit')
  }

  if (b !== undefined) {
    // Strip the longest shared prefix — the answer starts with it too, and
    // the interesting divergence happens after it. Padding `a` with the
    // minimum digit lets `a` be shorter than the shared prefix (it's
    // implicitly "a000…" for comparison purposes). `charAt` past the end of
    // a string returns '', which can never equal `b`'s single character, so
    // the loop still stops correctly once one side runs out.
    let n = 0
    while ((a.charAt(n) || ZERO) === b.charAt(n)) n++
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n))
  }

  const digitA = a ? DIGITS.indexOf(a.charAt(0)) : 0
  const digitB = b !== undefined ? DIGITS.indexOf(b.charAt(0)) : DIGITS.length

  if (digitB - digitA > 1) {
    const mid = Math.round((digitA + digitB) / 2)
    return DIGITS.charAt(mid)
  }
  // First digits are consecutive — no room for a digit strictly between
  // them, so borrow one more digit of precision.
  if (b && b.length > 1) return b.slice(0, 1)
  return DIGITS.charAt(digitA) + midpoint(a.slice(1), undefined)
}

/**
 * Generates a sort key that sorts strictly between `before` and `after`
 * (either may be `null` for "start of list" / "end of list").
 */
export function generateKeyBetween(before: string | null, after: string | null): string {
  return midpoint(before ?? '', after ?? undefined)
}
