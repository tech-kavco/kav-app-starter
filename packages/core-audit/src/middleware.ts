import type { MiddlewareHandler } from 'hono'
import { runWithAuditContext } from './context'

type Env = {
  Variables: {
    user?: { id: string } | null
    requestId?: string | null
  }
}

// Captures Who/Where for the lifetime of the request into AsyncLocalStorage so
// service-layer recordAudit() calls pick them up automatically. Must run AFTER
// whatever middleware sets `user` and `requestId` on the context (e.g.
// packages/core-http's requestId() + attachSession()).
export const auditContextMiddleware =
  <E extends Env = Env>(): MiddlewareHandler<E> =>
  (c, next) => {
    const user = c.get('user')
    const clientIp =
      c.req.header('x-real-ip') ?? c.req.header('x-forwarded-for')?.split(',').pop()?.trim() ?? null
    return runWithAuditContext(
      {
        actorUserId: user?.id ?? null,
        clientIp,
        clientUserAgent: c.req.header('user-agent') ?? null,
        requestId: c.get('requestId') ?? null,
      },
      () => next(),
    )
  }
