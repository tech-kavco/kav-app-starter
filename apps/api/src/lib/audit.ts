import { createAuditRecorder } from '@app/core-audit'
import { logger } from '@app/core-obs'
import type { AuditAction } from '@app/shared'
import { db } from './db'

// Binds packages/core-audit's recordAudit()/recordAuditBulk() to this app's
// db instance — see AGENTS.md > Audit trail and packages/core-audit/README.md.
//
// Specialized against the shared AuditAction enum: this is what actually
// enforces "every emitted action code is registered" at compile time — call
// recordAudit({ action: 'not.registered' }) anywhere and it fails to
// typecheck, no separate lint/test needed. See docs/Harness.md > Static
// analysis for why this replaces a Semgrep rule rather than adding one.
export const { recordAudit, recordAuditBulk } = createAuditRecorder<AuditAction>(db, {
  onError: (err, ctx) => logger.error('failed to record audit event', err, ctx),
})
