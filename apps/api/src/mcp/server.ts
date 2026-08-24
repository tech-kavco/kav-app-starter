import { randomUUID } from 'node:crypto'
import { runWithAuditContext } from '@app/core-audit'
import { ApiErrors, httpLogger, requestId } from '@app/core-http'
import { logger, metricsCollector, tracingMiddleware } from '@app/core-obs'
import { StreamableHTTPTransport } from '@hono/mcp'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { Hono } from 'hono'
import { registerProjectTools } from '../modules/project/project.mcp'
import { registerTaskTools } from '../modules/task/task.mcp'
import { type McpVariables, mcpAuth } from './auth'
import { registerTaskReferenceTools } from './task-reference'
import { ToolRegistry } from './tool-registry'

type McpSession = { transport: StreamableHTTPTransport; userId: string }

// One entry per live MCP session (keyed by the transport's own Mcp-Session-Id
// — NOT a fresh transport per HTTP request). A brand-new transport starts
// _initialized = false and the SDK 400s any non-`initialize` message sent to
// it, so a real multi-call client session requires reusing the same
// transport/server pair across requests. In-memory, single-process: fine at
// this app's scale (a handful of MCP clients); a session a client never
// explicitly closes (DELETE) leaks one small entry until the process
// restarts. See docs/MCP.md > Sessions are stateful.
const sessions = new Map<string, McpSession>()

// Tools are wired to the low-level `Server`'s tools/list + tools/call
// handlers directly (via ToolRegistry), not McpServer.registerTool() — see
// tool-registry.ts's header comment for why. McpServer is still used for
// connect()/transport/capability plumbing.
function buildServer(actor: { id: string }): McpServer {
  // The protocol's self-reported display name — what an MCP client shows in
  // its server list. SERVICE_NAME keeps it aligned with the name this app
  // reports in logs, traces, and audit events.
  const mcpServer = new McpServer({
    name: process.env.SERVICE_NAME ?? 'app-api',
    version: '1.0.0',
  })

  const registry = new ToolRegistry()
  registerTaskReferenceTools(registry, actor)
  registerTaskTools(registry, actor)
  registerProjectTools(registry, actor)

  mcpServer.server.registerCapabilities({ tools: {} })
  mcpServer.server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: registry.list() }))
  mcpServer.server.setRequestHandler(CallToolRequestSchema, (request) =>
    registry.call(request.params.name, request.params.arguments),
  )

  return mcpServer
}

export const mcpApp = new Hono<{ Variables: McpVariables }>()
  .use('*', tracingMiddleware())
  .use('*', requestId())
  .use(
    '*',
    httpLogger((fields) => logger.info('mcp request', fields), { skipPaths: [] }),
  )
  .use('*', metricsCollector())
  .use('*', mcpAuth())
  .all('/', async (c) => {
    const userId = c.get('mcpUserId')
    const incomingSessionId = c.req.header('mcp-session-id')
    let session = incomingSessionId ? sessions.get(incomingSessionId) : undefined

    if (session && session.userId !== userId) {
      throw ApiErrors.forbidden('Session belongs to a different token')
    }

    if (!session) {
      const transport = new StreamableHTTPTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (sessionId) => {
          sessions.set(sessionId, { transport, userId })
        },
        onsessionclosed: (sessionId) => {
          sessions.delete(sessionId)
        },
      })
      await buildServer({ id: userId }).connect(transport)
      session = { transport, userId }
    }

    return runWithAuditContext(
      {
        actorUserId: userId,
        clientIp: c.req.header('x-forwarded-for') ?? null,
        clientUserAgent: c.req.header('user-agent') ?? null,
        requestId: c.get('requestId') ?? null,
      },
      // biome-ignore lint/style/noNonNullAssertion: assigned above in both branches
      () => session!.transport.handleRequest(c),
    )
  })
