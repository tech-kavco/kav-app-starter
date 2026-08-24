import path from 'node:path'
import { auditContextMiddleware } from '@app/core-audit'
import {
  ApiErrors,
  type AuthVariables,
  attachSession,
  httpLogger,
  problemErrorHandler,
  requestId,
  requireAuth,
} from '@app/core-http'
import { logger, metricsCollector, registry, tracingMiddleware } from '@app/core-obs'
import { keyFromFileUrl, storage, urlFromKey } from '@app/core-storage'
import { oAuthDiscoveryMetadata, oAuthProtectedResourceMetadata } from 'better-auth/plugins'
import { Hono } from 'hono'
import { serveStatic } from 'hono/bun'
import { cors } from 'hono/cors'
import { can, userRoles } from './authz'
import { type AuthSession, type AuthUser, auth } from './lib/auth'
import { mcpApp } from './mcp/server'
import { auditRoutes } from './modules/audit/audit.routes'
import { projectRoutes } from './modules/project/project.routes'
import { findAttachmentByFileUrl, findTaskById } from './modules/task/task.repo'
import { taskRoutes } from './modules/task/task.routes'

const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:5173'

const api = new Hono<{ Variables: AuthVariables<AuthUser, AuthSession> }>()
  .use('*', tracingMiddleware())
  .use('*', requestId())
  .use(
    '*',
    httpLogger((fields) => logger.info('request', fields)),
  )
  .use('*', metricsCollector())
  .use(
    '*',
    cors({
      origin: webOrigin,
      credentials: true,
      allowHeaders: ['content-type', 'authorization', 'x-request-id'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      exposeHeaders: ['x-request-id'],
    }),
  )
  .use(
    '*',
    attachSession((headers) => auth.api.getSession({ headers })),
  )
  // Capture Who/Where into request-scoped storage for service-layer audit
  // emission. After attachSession (needs user) and requestId.
  .use('*', auditContextMiddleware())
  .on(['GET', 'POST'], '/auth/*', (c) => auth.handler(c.req.raw))
  .get('/health', (c) =>
    c.json({
      status: 'ok',
      service: process.env.SERVICE_NAME ?? 'app-api',
      time: new Date().toISOString(),
    }),
  )
  .get('/me', requireAuth<AuthUser, AuthSession>(), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const session = c.get('session')
    const roles = await userRoles(user.id)
    return c.json({
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      sessionExpiresAt: session?.expiresAt,
      roles,
    })
  })
  .route('/task', taskRoutes)
  .route('/project', projectRoutes)
  .route('/audit', auditRoutes)
  // File download — gated by auth + object-level authorization (the caller
  // must be able to read the attachment's parent task). Mirrors the pattern
  // in AGENTS.md for any future module that stores files via core-storage.
  .get('/files/*', requireAuth<AuthUser, AuthSession>(), async (c) => {
    const key = decodeURIComponent(c.req.path.replace(/^\/api\/files\//, ''))
    if (key.includes('..')) throw ApiErrors.badRequest('Invalid file key')

    const attachment = await findAttachmentByFileUrl(urlFromKey(key))
    if (!attachment) throw ApiErrors.notFound('File')
    const taskRow = await findTaskById(attachment.taskId)
    if (!taskRow) throw ApiErrors.notFound('File')

    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    // task.read is role_only now (shared visibility — see
    // docs/plans/task-module.md §2.9), so no resource is needed here.
    const { allowed } = await can({ id: user.id }, 'task.read')
    if (!allowed) throw ApiErrors.forbidden()

    const filePath = storage.resolvePath(keyFromFileUrl(attachment.fileUrl))
    const buffer = await Bun.file(filePath).arrayBuffer()
    return c.body(buffer, 200, {
      'content-disposition': `attachment; filename="${attachment.fileName}"`,
    })
  })

// Absolute (not cwd-relative) so it resolves the same whether the process
// is started from the repo root or from apps/api (bun --filter changes cwd).
const webDist = path.join(import.meta.dir, '../../web/dist')

export const app = new Hono()
  .route('/api', api)
  // Sibling of /api, not nested under it — the api sub-app's middleware
  // chain assumes a browser caller (attachSession resolves a cookie only,
  // so a bearer-authenticated MCP request would attribute audit events to a
  // null actor). Same rationale as /metrics below. See
  // docs/MCP.md > Endpoint placement.
  .route('/mcp', mcpApp)
  // OAuth discovery — RFC 8414 / RFC 9728 require these at a predictable
  // root path, not under /api/auth, so an MCP client can find them from just
  // the /mcp resource URL. See docs/MCP.md > OAuth flow.
  .get('/.well-known/oauth-authorization-server', (c) => oAuthDiscoveryMetadata(auth)(c.req.raw))
  .get('/.well-known/oauth-protected-resource', (c) =>
    oAuthProtectedResourceMetadata(auth)(c.req.raw),
  )
  // Prometheus scrape target — deliberately outside /api (conventional path,
  // and keeps it out of the CORS-gated surface).
  .get('/metrics', async (c) => {
    c.header('content-type', registry.contentType)
    return c.body(await registry.metrics())
  })
  // Single-service deploy: serve the built web SPA for everything else.
  // No-op locally where apps/web/dist doesn't exist — falls through to
  // notFound below, which is fine since local web dev runs on :5173.
  .use('/*', serveStatic({ root: webDist }))
  .get('/*', (c, next) => {
    if (
      c.req.path.startsWith('/api/') ||
      c.req.path === '/mcp' ||
      c.req.path === '/metrics' ||
      c.req.path.startsWith('/.well-known/')
    ) {
      return next()
    }
    return serveStatic({ root: webDist, path: 'index.html' })(c, next)
  })

app.onError(
  problemErrorHandler((err, requestId) => logger.error('unhandled error', err, { requestId })),
)
app.notFound((c) => {
  c.header('content-type', 'application/problem+json')
  return c.json(
    {
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      code: 'not_found',
      detail: `No route for ${c.req.method} ${c.req.path}`,
      instance: c.req.path,
    },
    404,
  )
})

export type AppType = typeof api
