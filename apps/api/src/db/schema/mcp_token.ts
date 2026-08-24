import { newUuid } from '@app/shared'
import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { users } from './users'

// Long-lived credentials for MCP clients (Claude Code, etc.) — see
// docs/MCP.md > Authentication — two paths. There is no API-key/service-token concept
// elsewhere in this app (better-auth's `bearer` plugin only re-presents an
// existing short-lived *session* token, it doesn't mint long-lived keys), so
// this is a small purpose-built table. Only `tokenHash` (sha256 of the raw
// token) is ever stored — the raw token is shown once, at issuance
// (`bun run mcp:create-token`), and never persisted.
export const mcpToken = pgTable(
  'mcp_token',
  {
    id: uuid().primaryKey().$defaultFn(newUuid),
    userId: uuid()
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    // Operator-facing label (e.g. "claude-code-laptop") — not sensitive.
    name: text().notNull(),
    tokenHash: text().notNull().unique(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp({ withTimezone: true }),
    // Revocable rather than deletable, mirroring user_role — a revoked
    // token's history (who held it, when) survives the revocation.
    revokedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('mcp_token_user_id_idx').on(t.userId)],
)

export type McpTokenRow = typeof mcpToken.$inferSelect
export type NewMcpTokenRow = typeof mcpToken.$inferInsert
