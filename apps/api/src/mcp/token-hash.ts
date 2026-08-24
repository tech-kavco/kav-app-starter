import { createHash, randomBytes } from 'node:crypto'

const TOKEN_PREFIX = 'mcp_'

// Raw token shown once at issuance (bun run mcp:create-token) — only its
// hash is ever persisted (see db/schema/mcp_token.ts).
export function generateToken(): string {
  return `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
