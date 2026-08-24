import { and, asc, eq, isNull } from 'drizzle-orm'
import { taskComment } from '../../db/schema'
import { db } from '../../lib/db'

// Free text can carry personal data — see AGENTS.md > PII access ("default
// to Tier A if unsure"). No inline db.select().where() on this table
// outside this file.
export async function listCommentsByTask(taskId: string) {
  return db
    .select()
    .from(taskComment)
    .where(and(eq(taskComment.taskId, taskId), isNull(taskComment.deletedAt)))
    .orderBy(asc(taskComment.createdAt))
}

export async function findCommentById(id: string) {
  const [row] = await db
    .select()
    .from(taskComment)
    .where(and(eq(taskComment.id, id), isNull(taskComment.deletedAt)))
    .limit(1)
  return row ?? null
}

export async function createComment(input: typeof taskComment.$inferInsert) {
  // A single-row insert() always returns exactly one row (or throws).
  const [row] = await db.insert(taskComment).values(input).returning()
  if (!row) throw new Error('insert returned no row')
  return row
}

export async function updateComment(id: string, body: string) {
  const [row] = await db
    .update(taskComment)
    .set({ body, updatedAt: new Date() })
    .where(eq(taskComment.id, id))
    .returning()
  return row ?? null
}

export async function softDeleteComment(id: string): Promise<void> {
  await db.update(taskComment).set({ deletedAt: new Date() }).where(eq(taskComment.id, id))
}
