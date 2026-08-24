import { and, desc, eq } from 'drizzle-orm'
import { auditEvent } from '../../db/schema'
import { db } from '../../lib/db'

// audit_event is append-only at the DB level (BEFORE UPDATE/DELETE/TRUNCATE
// trigger — see packages/core-audit). This module is read-only to match:
// it must never grow an update/delete method against this table.
export async function listAuditEvents(entityType: string, entityId: string) {
  return db
    .select()
    .from(auditEvent)
    .where(and(eq(auditEvent.entityType, entityType), eq(auditEvent.entityId, entityId)))
    .orderBy(desc(auditEvent.createdAt))
}
