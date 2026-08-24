import { and, eq, isNull } from 'drizzle-orm'
import { mcpToken } from '../db/schema'
import { db } from '../lib/db'

export async function findActiveTokenByHash(tokenHash: string) {
  const [row] = await db
    .select()
    .from(mcpToken)
    .where(and(eq(mcpToken.tokenHash, tokenHash), isNull(mcpToken.revokedAt)))
    .limit(1)
  return row ?? null
}

export async function touchLastUsed(id: string): Promise<void> {
  await db.update(mcpToken).set({ lastUsedAt: new Date() }).where(eq(mcpToken.id, id))
}

export async function createToken(input: typeof mcpToken.$inferInsert) {
  const [row] = await db.insert(mcpToken).values(input).returning()
  if (!row) throw new Error('insert returned no row')
  return row
}
