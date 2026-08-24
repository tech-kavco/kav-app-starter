import { z } from 'zod'

// ─── Task comment contract ──────────────────────────────────────────────
// Free text can carry personal data, so per AGENTS.md > PII access ("default
// to Tier A if unsure") comments are read/written only through
// task-comment.repo.ts, same as any other Tier A column.

export const taskCommentSchema = z.object({
  id: z.string().uuid(),
  taskId: z.string().uuid(),
  authorId: z.string().uuid(),
  body: z.string(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})
export type TaskComment = z.infer<typeof taskCommentSchema>

export const createTaskCommentInput = z.object({
  body: z.string().min(1).max(5000),
})
export type CreateTaskCommentInput = z.infer<typeof createTaskCommentInput>

export const updateTaskCommentInput = z.object({
  body: z.string().min(1).max(5000),
})
export type UpdateTaskCommentInput = z.infer<typeof updateTaskCommentInput>
