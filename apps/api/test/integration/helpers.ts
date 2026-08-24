import type { RoleCode } from '@app/shared'
import { app } from '../../src/app'
import { userRole } from '../../src/db/schema'
import { db } from '../../src/lib/db'
import { createToken } from '../../src/mcp/token.repo'
import { generateToken, hashToken } from '../../src/mcp/token-hash'

// Integration-test helper: signs a fresh user up via the real /api/auth
// routes (through `app`, no network listener needed — Hono's app.request()
// runs the whole middleware chain in-process), grants a role via a direct
// DB insert (mirroring scripts/create-user.ts), then signs in and returns a
// cookie header usable on subsequent app.request() calls.
//
// Callers should generate a unique email per test (e.g. `it-${crypto.randomUUID()}@example.com`)
// — these tests run against a real, persistent Postgres, not a per-test
// ephemeral DB, so email collisions across runs are avoided by uniqueness
// rather than teardown. That Postgres must be TEST_DATABASE_URL (the local
// docker-compose instance, started by `bun run test:integration:setup`),
// NEVER DATABASE_URL — db.ts's resolveDatabaseUrl() enforces this via
// NODE_ENV, because a suite that seeds and never tears down quietly
// accumulates orphaned rows in whatever database it is pointed at.
export async function signUpAndSignIn(opts: {
  email: string
  password: string
  name: string
  role?: RoleCode
}): Promise<{ userId: string; cookie: string }> {
  const signUpRes = await app.request('/api/auth/sign-up/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: opts.email, password: opts.password, name: opts.name }),
  })
  if (!signUpRes.ok) {
    throw new Error(`sign-up failed: ${signUpRes.status} ${await signUpRes.text()}`)
  }
  const { user } = (await signUpRes.json()) as { user: { id: string } }

  if (opts.role) {
    await db.insert(userRole).values({ userId: user.id, roleCode: opts.role })
  }

  const signInRes = await app.request('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: opts.email, password: opts.password }),
  })
  if (!signInRes.ok) {
    throw new Error(`sign-in failed: ${signInRes.status} ${await signInRes.text()}`)
  }
  const setCookie = signInRes.headers.get('set-cookie')
  if (!setCookie) throw new Error('sign-in response carried no set-cookie header')
  // Only the name=value pair matters for the request Cookie header — strip
  // each Set-Cookie's trailing attributes (Path, HttpOnly, SameSite, ...).
  const cookie = setCookie
    .split(', ')
    .map((c) => c.split(';')[0])
    .join('; ')

  return { userId: user.id, cookie }
}

export function uniqueEmail(label: string): string {
  return `it-${label}-${crypto.randomUUID()}@example.com`
}

// Mirrors bun run mcp:create-token — mints an MCP bearer token directly
// against the db instead of shelling out, for the MCP integration suite.
export async function mintMcpToken(userId: string, name = 'integration-test'): Promise<string> {
  const token = generateToken()
  await createToken({ userId, name, tokenHash: hashToken(token) })
  return token
}

// ─── MCP wire-protocol helpers ──────────────────────────────────────────
// Shared by mcp.int.test.ts and task-mcp.int.test.ts — driving the actual
// JSON-RPC-over-HTTP wire protocol (StreamableHTTPTransport, stateful
// session mode — see docs/MCP.md > Sessions are stateful), not calling service
// functions directly, so a real client's exact request/response shape is
// what's under test.

// Responses are SSE-framed (`event: message\ndata: {...}`), not plain JSON,
// regardless of the Accept header sent — the StreamableHTTP transport always
// frames this way. A real client (Claude Code) parses the same format.
export async function readSseJson(res: Response): Promise<unknown> {
  const text = await res.text()
  const dataLine = text.split('\n').find((line) => line.startsWith('data: '))
  if (!dataLine) throw new Error(`no SSE data line in response: ${text}`)
  return JSON.parse(dataLine.slice('data: '.length))
}

export type JsonRpcResponse = {
  jsonrpc: '2.0'
  id?: number
  result?: { content: Array<{ type: string; text: string }>; isError?: boolean }
  error?: { code: number; message: string }
}

export async function mcpPost(token: string, body: unknown, sessionId?: string) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json',
    authorization: `Bearer ${token}`,
  }
  if (sessionId) headers['mcp-session-id'] = sessionId
  return app.request('/mcp', { method: 'POST', headers, body: JSON.stringify(body) })
}

export async function initMcpSession(token: string): Promise<string> {
  const res = await mcpPost(token, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'integration-test', version: '1.0.0' },
    },
  })
  if (res.status !== 200) throw new Error(`initialize failed: ${res.status} ${await res.text()}`)
  const sessionId = res.headers.get('mcp-session-id')
  if (!sessionId) throw new Error('initialize response carried no mcp-session-id header')
  await readSseJson(res)

  const notifyRes = await mcpPost(
    token,
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    sessionId,
  )
  if (notifyRes.status >= 300) {
    throw new Error(`notifications/initialized failed: ${notifyRes.status}`)
  }

  return sessionId
}

let nextMcpRequestId = 1

export async function callMcpTool(
  token: string,
  sessionId: string,
  name: string,
  args: unknown,
): Promise<{ isError: boolean; data: unknown }> {
  nextMcpRequestId += 1
  const res = await mcpPost(
    token,
    {
      jsonrpc: '2.0',
      id: nextMcpRequestId,
      method: 'tools/call',
      params: { name, arguments: args },
    },
    sessionId,
  )
  if (res.status !== 200) throw new Error(`tools/call failed: ${res.status} ${await res.text()}`)
  const body = (await readSseJson(res)) as JsonRpcResponse
  if (body.error) throw new Error(`protocol error: ${body.error.message}`)
  if (!body.result)
    throw new Error(`tools/call response carried no result: ${JSON.stringify(body)}`)
  const result = body.result
  const text = result.content[0]?.text ?? '{}'
  // Error results (ToolRegistry.call()'s catch branch) carry a plain error
  // message, not JSON — only successful results are toolResult()'s JSON.
  const data = result.isError ? text : JSON.parse(text)
  return { isError: result.isError ?? false, data }
}
