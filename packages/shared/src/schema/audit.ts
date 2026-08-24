import { z } from 'zod'

// ─── Audit trail contract ──────────────────────────────────────────────
// Cross-app contract for the immutable audit log (packages/core-audit owns
// the audit_event table + append-only trigger; this file is the schema
// source of truth consumed by both API and web).

export const auditActorType = z.enum(['user', 'system'])
export type AuditActorType = z.infer<typeof auditActorType>

// Standardized action taxonomy: `<entity>.<verb>`. Add new actions here in
// the same commit that emits them (see AGENTS.md > Audit trail) — a Zod
// enum, not a native Postgres ENUM, so adding one never needs a migration.
export const auditAction = z.enum([
  'auth.login_succeeded',
  'auth.login_failed',
  'auth.password_changed',
  'task.create',
  'task.update',
  'task.status_change',
  'task.delete',
  'task.attachment.create',
  'task.comment.create',
  'task.comment.update',
  'task.comment.delete',
  'project.create',
  'project.update',
  'project.status_change',
  'project.archive',
])
export type AuditAction = z.infer<typeof auditAction>

// Entity types touched by audited actions.
export const auditEntityType = z.enum(['user', 'task', 'project'])
export type AuditEntityType = z.infer<typeof auditEntityType>

// Serialized shape of one audit event (the audit_event row). `createdAt` is
// an ISO 8601 UTC string; `metadata` holds the masked delta/flags.
export const auditEventSchema = z.object({
  id: z.string().uuid(),
  createdAt: z.string().datetime(),
  actorUserId: z.string().uuid().nullable(),
  actorType: auditActorType,
  actorRole: z.string().nullable(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  fromStatus: z.string().nullable(),
  toStatus: z.string().nullable(),
  metadata: z.unknown().nullable(),
  clientIp: z.string().nullable(),
  clientUserAgent: z.string().nullable(),
  requestId: z.string().nullable(),
  service: z.string(),
})
export type AuditEvent = z.infer<typeof auditEventSchema>

// GET /audit query — see the `audit` module's read-only API and
// docs/plans/task-module.md §2.7. entityId isn't restricted to uuid; the
// audit_event table stores it as plain text to allow non-uuid entity keys.
export const listAuditQuery = z.object({
  entityType: auditEntityType,
  entityId: z.string().min(1),
})
export type ListAuditQuery = z.infer<typeof listAuditQuery>
