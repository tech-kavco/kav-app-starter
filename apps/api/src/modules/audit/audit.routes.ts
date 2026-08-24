import { type AuthVariables, requireAuth } from '@app/core-http'
import { listAuditQuery } from '@app/shared'
import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import type { AuthSession, AuthUser } from '../../lib/auth'
import * as service from './audit.service'

export const auditRoutes = new Hono<{ Variables: AuthVariables<AuthUser, AuthSession> }>()
  .use('*', requireAuth<AuthUser, AuthSession>())
  .get('/', zValidator('query', listAuditQuery), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const { entityType, entityId } = c.req.valid('query')
    const rows = await service.listAuditEvents({ id: user.id }, entityType, entityId)
    return c.json({ items: rows })
  })
