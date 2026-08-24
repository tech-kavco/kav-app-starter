import { AsyncLocalStorage } from 'node:async_hooks'

// Per-request Who/Where captured by the audit-context middleware and read by
// service-layer recordAudit() calls — no need to thread the Hono context
// through every service function. Services still emit the semantic action
// explicitly; this is just the automatic Who/Where plumbing.
export interface AuditContext {
  actorUserId: string | null
  clientIp: string | null
  clientUserAgent: string | null
  requestId: string | null
}

const storage = new AsyncLocalStorage<AuditContext>()

export function runWithAuditContext<T>(ctx: AuditContext, fn: () => T): T {
  return storage.run(ctx, fn)
}

// Undefined when called outside a request scope (e.g. seed scripts, cron).
export function getAuditContext(): AuditContext | undefined {
  return storage.getStore()
}
