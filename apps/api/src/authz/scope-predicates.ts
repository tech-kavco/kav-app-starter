import type { ScopePredicate } from './matrix'

// Resource carries the identifying ids a predicate may need, pre-resolved by
// the caller (service layer) — e.g. from the task row it just fetched.
// evaluateScope stays synchronous and DB-free on purpose: for this example
// module every predicate can be decided from ids the caller already has.
export type Resource = {
  ownerId?: string
}

export function evaluateScope(
  predicate: ScopePredicate,
  userId: string,
  resource: Resource,
): boolean {
  switch (predicate) {
    case 'global':
    case 'role_only':
      // 'global' is reached only for a bypass role (can() short-circuits
      // before evaluating predicates for those); 'role_only' means holding
      // the role suffices — no resource to check.
      return true
    case 'owner_own':
      return resource.ownerId === userId
  }
}
