// Issues a long-lived MCP bearer token for an existing user — see
// docs/MCP.md > Authentication — two paths. Run via:
//   bun run mcp:create-token -- <email> "<token name>"
//
// The token inherits whatever role the user's account already holds (MCP
// tools go through the same authz matrix as the REST API) — grant a role
// first via dev:create-user if the account doesn't have one yet.
//
// The raw token is printed once and never stored — only its hash
// (db/schema/mcp_token.ts). Losing it means issuing a new one.
import { eq } from 'drizzle-orm'
import { users } from '../db/schema'
import { db } from '../lib/db'
import { createToken } from '../mcp/token.repo'
import { generateToken, hashToken } from '../mcp/token-hash'

const [email, name] = process.argv.slice(2)

if (!email || !name) {
  console.error('Usage: bun run mcp:create-token -- <email> "<token name>"')
  process.exit(1)
}

const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1)

if (!user) {
  console.error(`[create-mcp-token] no user found for ${email}`)
  process.exit(1)
}

const token = generateToken()
await createToken({ userId: user.id, name, tokenHash: hashToken(token) })

console.log(`[create-mcp-token] OK: token "${name}" issued for ${email}`)
console.log(token)
console.log('[create-mcp-token] Shown once — store it now (e.g. in your MCP client config).')
process.exit(0)
