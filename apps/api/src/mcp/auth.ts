import { ApiErrors } from '@app/core-http'
import type { MiddlewareHandler } from 'hono'
import { auth } from '../lib/auth'
import * as tokenRepo from './token.repo'
import { hashToken } from './token-hash'

export type McpVariables = {
  mcpUserId: string
  requestId: string
}

// Two ways to authenticate to the MCP transport — see docs/MCP.md >
// Authentication — two paths, and > OAuth flow:
//   1. A long-lived scripted token (`mcp:create-token`) — checked first,
//      cheap local lookup. For headless/CI use where an interactive OAuth
//      consent flow isn't possible.
//   2. An OAuth access token from the interactive "connect" flow (the
//      `mcp` plugin's oauthAccessToken table), resolved the same way
//      better-auth's own `withMcpAuth()` would (`auth.api.getMcpSession()`).
//      This is what a client like Claude Code/claude.ai gets after the
//      browser login+consent round trip.
// Deliberately not better-auth's session cookie (attachSession()) for
// either path: an MCP client over HTTP can't hold a browser cookie.
export function mcpAuth(): MiddlewareHandler<{ Variables: McpVariables }> {
  return async (c, next) => {
    const header = c.req.header('authorization')
    const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : null
    if (!token) throw ApiErrors.unauthorized('Missing bearer token')

    const row = await tokenRepo.findActiveTokenByHash(hashToken(token))
    if (row) {
      await tokenRepo.touchLastUsed(row.id)
      c.set('mcpUserId', row.userId)
      await next()
      return
    }

    const oauthSession = await auth.api.getMcpSession({ headers: c.req.raw.headers })
    if (!oauthSession) throw ApiErrors.unauthorized('Invalid or revoked token')
    c.set('mcpUserId', oauthSession.userId)
    await next()
  }
}
