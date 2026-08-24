// Pure decision function — no DB, no app types. Caller resolves which roles
// the actor holds, supplies the app's own permission matrix + bypass roles +
// public-action set, and hands in how each scope predicate evaluates for the
// resource. Keeping this pure makes it trivially testable from fixtures and
// keeps the app's async `can()` glue layer (DB lookups) thin.
//
// The app-specific matrix (which role can do what) is NOT part of this
// package — see AGENTS.md > Authorization. That matrix typically lives at
// apps/api/src/authz/matrix.ts and is passed in via `matrix` below.

export type ScopePredicate = string

export type Rule<Role extends string> = Partial<Record<Role, ScopePredicate>>

export type PermissionMatrix<Action extends string, Role extends string> = Partial<
  Record<Action, Rule<Role>>
>

export function decideAccess<Action extends string, Role extends string>(args: {
  roles: readonly Role[]
  action: Action
  // Actions that require no authentication at all.
  publicActions?: ReadonlySet<Action>
  // Roles that bypass the matrix entirely (e.g. a super-admin role).
  bypassRoles?: ReadonlySet<Role>
  matrix: PermissionMatrix<Action, Role>
  checkPredicate: (predicate: ScopePredicate, role: Role) => boolean
}): boolean {
  const { roles, action, matrix, checkPredicate } = args
  const publicActions = args.publicActions ?? new Set<Action>()
  const bypassRoles = args.bypassRoles ?? new Set<Role>()

  if (publicActions.has(action)) return true
  if (roles.length === 0) return false
  if (roles.some((role) => bypassRoles.has(role))) return true

  const rule = matrix[action]
  if (!rule) return false

  for (const role of roles) {
    const predicate = rule[role]
    if (!predicate) continue
    if (checkPredicate(predicate, role)) return true
  }
  return false
}
