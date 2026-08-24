import { decideAccess } from '@app/core-authz'
import type { RoleCode } from '@app/shared'
import { and, eq, isNull } from 'drizzle-orm'
import { userRole } from '../db/schema'
import { db } from '../lib/db'
import {
  type ActionCode,
  BYPASS_ROLES,
  PERMISSION_MATRIX,
  PUBLIC_ACTIONS,
  type ScopePredicate,
} from './matrix'
import { evaluateScope, type Resource } from './scope-predicates'

export async function userRoles(userId: string): Promise<RoleCode[]> {
  const rows = await db
    .select({ roleCode: userRole.roleCode })
    .from(userRole)
    .where(and(eq(userRole.userId, userId), isNull(userRole.revokedAt)))
  return rows.map((r) => r.roleCode as RoleCode)
}

// The effective role an action is authorized under, for the audit trail's
// actorRole field (see AGENTS.md > Audit trail). Best-effort: prefers the
// bypass role if held, otherwise the first active role.
export function effectiveRole(roles: RoleCode[]): RoleCode | null {
  if (roles.some((r) => BYPASS_ROLES.has(r))) {
    return roles.find((r) => BYPASS_ROLES.has(r)) ?? null
  }
  return roles[0] ?? null
}

export async function can(
  actor: { id: string } | null,
  action: ActionCode,
  resource: Resource = {},
): Promise<{ allowed: boolean; roles: RoleCode[] }> {
  if (PUBLIC_ACTIONS.has(action)) return { allowed: true, roles: [] }
  if (!actor) return { allowed: false, roles: [] }

  const roles = await userRoles(actor.id)
  const allowed = decideAccess({
    roles,
    action,
    matrix: PERMISSION_MATRIX,
    publicActions: PUBLIC_ACTIONS,
    bypassRoles: BYPASS_ROLES,
    // packages/core-authz's ScopePredicate is deliberately opaque (`string`);
    // this app owns the narrower ScopePredicate union from ./matrix, and
    // PERMISSION_MATRIX only ever assigns values from that union — safe cast.
    checkPredicate: (predicate) => evaluateScope(predicate as ScopePredicate, actor.id, resource),
  })
  return { allowed, roles }
}

// Gate for LIST endpoints, where there is no single resource to evaluate a
// scope predicate against. "Can the actor see *a* scoped view of this
// resource type" only requires holding a role with *some* matrix entry for
// the action — the entry's predicate (e.g. owner_or_assigned) describes how
// the caller must then filter the query, not whether the actor may call it
// at all. Evaluating a resource-dependent predicate against an empty
// resource here would always fail owner_or_assigned-style predicates, wrongly
// denying every non-bypass role. See task.service.ts's listTasks for the
// downstream filter this pairs with.
export async function canList(
  actor: { id: string } | null,
  action: ActionCode,
): Promise<{ allowed: boolean; roles: RoleCode[] }> {
  if (PUBLIC_ACTIONS.has(action)) return { allowed: true, roles: [] }
  if (!actor) return { allowed: false, roles: [] }

  const roles = await userRoles(actor.id)
  if (roles.some((r) => BYPASS_ROLES.has(r))) return { allowed: true, roles }

  const rule = PERMISSION_MATRIX[action] as Partial<Record<RoleCode, ScopePredicate>>
  const allowed = !!rule && roles.some((r) => !!rule[r])
  return { allowed, roles }
}
