import { describe, expect, it } from 'bun:test'
import { app } from '../../src/app'

// Integration suite — hits a REAL Postgres via app.request() (no network
// listener), driving the actual MCP wire protocol (JSON-RPC over HTTP,
// StreamableHTTPTransport in stateful/session-scoped mode — see
// docs/MCP.md > Sessions are stateful). Tool-specific coverage (task_*, project_*)
// lives in task-mcp.int.test.ts; this file is for transport/auth-layer
// behavior that applies regardless of which tool is called.

describe('MCP server (integration)', () => {
  it('rejects a request with no bearer token', async () => {
    const res = await app.request('/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'x', version: '1' },
        },
      }),
    })
    expect(res.status).toBe(401)
  })
})
