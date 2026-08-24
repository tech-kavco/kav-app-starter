import { auditEvent, type NewAuditEventRow } from './audit-event'
import { getAuditContext } from './context'
import { maskMetadata } from './mask'

export interface RecordAuditInput<Action extends string = string> {
  // Standardized action, e.g. 'task.status_change'. Typed against the app's
  // own action union when the caller specializes the generic — see
  // createAuditRecorder<MyActionUnion>(db).
  action: Action
  entityType: string
  entityId?: string | null
  fromStatus?: string | null
  toStatus?: string | null
  // Who overrides — default actorUserId comes from the request context.
  // Services pass actorRole explicitly (the role under which the action was
  // authorized); IP / User-Agent / requestId are pulled from context.
  actorUserId?: string | null
  actorRole?: string | null
  actorType?: 'user' | 'system'
  metadata?: Record<string, unknown> | null
  // Metadata keys (beyond the built-in denylist) whose values are PII and must
  // be masked as phone numbers.
  piiFields?: string[]
}

export type AuditRecorderErrorContext = {
  action: string
  entityType: string
  entityId?: string | null
  requestId?: string | null
}

export type AuditRecorderOptions = {
  // Called on insert failure instead of throwing (see reliability note below).
  // Defaults to console.error so failures are never silent even with no
  // logging package wired in.
  onError?: (err: unknown, context: AuditRecorderErrorContext) => void
}

// Structural type: any Drizzle db instance with the auditEvent table
// registered satisfies this — no dependency on a specific driver (postgres-js,
// node-postgres, ...) or on the app's full schema. `values` is declared with
// two call signatures (not a single union-parameter signature) because
// that's how Drizzle itself overloads insert().values() for a single row vs.
// a batch — a union-parameter signature is not structurally assignable from it.
export type AuditDb = {
  insert: (table: typeof auditEvent) => {
    values: {
      (v: NewAuditEventRow): Promise<unknown>
      (v: NewAuditEventRow[]): Promise<unknown>
    }
  }
}

// Binds recordAudit()/recordAuditBulk() to a concrete db instance. Call this
// once at app startup (alongside your db client) and pass the returned
// functions down to services — see AGENTS.md > Audit trail.
//
// Reliability note: the business write has already committed by the time a
// service calls this, so a failed audit insert is logged loudly (via
// onError) but does NOT throw — surfacing an error after a successful action
// would be misleading and cannot roll it back. Making the audit insert atomic
// with the business write (same transaction) is a deliberate app-level
// hardening choice, not something this package assumes. Immutability of rows
// that DO land is enforced at the DB level (trigger) regardless — see
// README.md.
export function createAuditRecorder<Action extends string = string>(
  db: AuditDb,
  options: AuditRecorderOptions = {},
) {
  const onError =
    options.onError ??
    ((err: unknown, context: AuditRecorderErrorContext) =>
      console.error('failed to record audit event', err, context))

  async function recordAudit(input: RecordAuditInput<Action>): Promise<void> {
    const ctx = getAuditContext()
    const metadata = maskMetadata(input.metadata, input.piiFields)
    try {
      await db.insert(auditEvent).values({
        actorUserId: input.actorUserId ?? ctx?.actorUserId ?? null,
        actorType: input.actorType ?? 'user',
        actorRole: input.actorRole ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        fromStatus: input.fromStatus ?? null,
        toStatus: input.toStatus ?? null,
        metadata,
        clientIp: ctx?.clientIp ?? null,
        clientUserAgent: ctx?.clientUserAgent ?? null,
        requestId: ctx?.requestId ?? null,
      })
    } catch (err) {
      onError(err, {
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        requestId: ctx?.requestId,
      })
    }
  }

  // Bulk variant — one INSERT for a batch of events (e.g. per-item events from
  // a bulk import, which would otherwise be N round-trips). Still one audit
  // event per action; only the transport is batched. Same reliability
  // contract as recordAudit.
  async function recordAuditBulk(inputs: RecordAuditInput<Action>[]): Promise<void> {
    if (inputs.length === 0) return
    const ctx = getAuditContext()
    try {
      await db.insert(auditEvent).values(
        inputs.map((input) => ({
          actorUserId: input.actorUserId ?? ctx?.actorUserId ?? null,
          actorType: input.actorType ?? ('user' as const),
          actorRole: input.actorRole ?? null,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          fromStatus: input.fromStatus ?? null,
          toStatus: input.toStatus ?? null,
          metadata: maskMetadata(input.metadata, input.piiFields),
          clientIp: ctx?.clientIp ?? null,
          clientUserAgent: ctx?.clientUserAgent ?? null,
          requestId: ctx?.requestId ?? null,
        })),
      )
    } catch (err) {
      onError(err, {
        action: inputs[0]?.action ?? '',
        entityType: inputs[0]?.entityType ?? '',
        requestId: ctx?.requestId,
      })
    }
  }

  return { recordAudit, recordAuditBulk }
}
