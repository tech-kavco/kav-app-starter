import { newUuid } from '@app/shared'
import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

// Append-only, immutable compliance audit log. One row per state-changing
// action across the system — see AGENTS.md > Audit trail.
//
// 🛑 Immutability is enforced at the DB level by a BEFORE UPDATE/DELETE/
// TRUNCATE trigger — see sql/audit-event-immutable.sql in this package and
// README.md for how to wire it into your migrations. Do NOT add update/delete
// methods against this table. Correction policy: never mutate a row — append
// a new compensating event referencing the original via metadata.
//
// PII rule: values written into `metadata` MUST be masked (see mask.ts).
// Never store raw phone/email/password/token here.
export const auditEvent = pgTable(
  'audit_event',
  {
    id: uuid().primaryKey().$defaultFn(newUuid),

    // ── When ── UTC. Postgres stores timestamptz in UTC; serialize ISO 8601.
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),

    // ── Who ── actorUserId is a bare uuid column (not a foreign key) so this
    // package has no dependency on the app's users table. Wire the FK
    // yourself in the app's schema if you want referential integrity — e.g.
    // `references(() => users.id, { onDelete: 'restrict' })`, so an actor can
    // never be hard-deleted out from under their audit history.
    actorUserId: uuid(),
    actorType: text().notNull().default('user'), // 'user' | 'system'
    actorRole: text(), // effective role snapshot at action time

    // ── What ── standardized taxonomy, e.g. 'task.status_change'. Validated
    // app-side via the Zod `auditAction` type in packages/shared (no native
    // PG ENUM, so registering a new action never needs a migration).
    action: text().notNull(),

    // ── Why / Context ──
    entityType: text().notNull(), // e.g. 'task'
    entityId: text(), // text (not uuid) to allow non-uuid entity keys
    fromStatus: text(),
    toStatus: text(),
    metadata: jsonb(), // masked delta / reason / flags

    // ── Where ── captured per-request (not login-time).
    clientIp: text(),
    clientUserAgent: text(),
    requestId: text(), // correlates with the request-id middleware
    service: text().notNull().default('api'), // ready for microservices
  },
  (t) => [
    index('audit_event_entity_idx').on(t.entityType, t.entityId, t.createdAt),
    index('audit_event_actor_idx').on(t.actorUserId, t.createdAt),
    index('audit_event_action_idx').on(t.action, t.createdAt),
    index('audit_event_created_at_idx').on(t.createdAt),
  ],
)

export type AuditEventRow = typeof auditEvent.$inferSelect
export type NewAuditEventRow = typeof auditEvent.$inferInsert
