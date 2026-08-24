import type { Rule } from '@app/core-authz'
import type { RoleCode } from '@app/shared'

// The app-specific policy layer — see AGENTS.md > Authorization.
// packages/core-authz only knows how to walk a matrix; this file IS the
// matrix for the task/project module. A real app's own domain modules
// extend this file (or replace it) as they add actions.

export type ActionCode =
  | 'task.create'
  | 'task.read'
  | 'task.update'
  | 'task.delete'
  | 'task.status_change'
  | 'task.attachment.create'
  | 'task.comment.create'
  | 'task.comment.update'
  | 'task.comment.delete'
  | 'project.create'
  | 'project.read'
  | 'project.update'
  | 'project.archive'
  | 'audit.read'

// Predicate names this app's evaluateScope() (scope-predicates.ts) knows how
// to interpret. See packages/core-authz — the predicate string itself is
// opaque to decideAccess; only evaluateScope assigns it meaning.
export type ScopePredicate = 'global' | 'role_only' | 'owner_own'

// No unauthenticated action in this example module.
export const PUBLIC_ACTIONS: ReadonlySet<ActionCode> = new Set()

// admin bypasses the matrix entirely (see packages/core-authz's decideAccess).
export const BYPASS_ROLES: ReadonlySet<RoleCode> = new Set(['admin'])

// `satisfies` forces every ActionCode to have a matrix row (even an empty
// `{}`, meaning "bypass-role only") — so registering an action and forgetting
// its access rule fails to typecheck, not just fails review.
export const PERMISSION_MATRIX = {
  // Shared visibility — every member sees every task (docs/plans/task-module.md
  // §2.9). `task.delete` and the comment mutations stay owner-only on
  // purpose: anyone can edit or close anyone else's task, but only its
  // creator/author can destroy it — the one place `owner_own` is still
  // exercised.
  'task.create': { member: 'role_only' },
  'task.read': { member: 'role_only', viewer: 'role_only' },
  'task.update': { member: 'role_only' },
  'task.delete': { member: 'owner_own' },
  'task.status_change': { member: 'role_only' },
  'task.attachment.create': { member: 'role_only' },
  'task.comment.create': { member: 'role_only' },
  'task.comment.update': { member: 'owner_own' },
  'task.comment.delete': { member: 'owner_own' },
  'project.create': { member: 'role_only' },
  'project.read': { member: 'role_only', viewer: 'role_only' },
  'project.update': { member: 'role_only' },
  'project.archive': { member: 'role_only' },
  'audit.read': { member: 'role_only', viewer: 'role_only' },
  // An empty rule (`'some.action': {}`) means "bypass roles only" — i.e.
  // admin-only. Use it for actions whose data is sensitive enough that no
  // ordinary role should reach it.
} satisfies Record<ActionCode, Rule<RoleCode>>
