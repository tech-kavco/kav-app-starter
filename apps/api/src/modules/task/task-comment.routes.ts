import { type AuthVariables, requireAuth } from '@app/core-http'
import { idParamSchema, updateTaskCommentInput } from '@app/shared'
import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import type { AuthSession, AuthUser } from '../../lib/auth'
import * as service from './task-comment.service'

// Mounted at /task/comments — a comment id is globally unique, so update
// and delete don't need the parent task's id in the path (see
// docs/plans/task-module.md §3.5). List/create live on task.routes.ts's
// /:id/comments instead, since those genuinely need the parent task id.
export const taskCommentRoutes = new Hono<{ Variables: AuthVariables<AuthUser, AuthSession> }>()
  .use('*', requireAuth<AuthUser, AuthSession>())
  .patch(
    '/:id',
    zValidator('param', idParamSchema),
    zValidator('json', updateTaskCommentInput),
    async (c) => {
      // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
      const user = c.get('user')!
      const row = await service.updateComment(
        { id: user.id },
        c.req.valid('param').id,
        c.req.valid('json'),
      )
      return c.json(row)
    },
  )
  .delete('/:id', zValidator('param', idParamSchema), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    await service.deleteComment({ id: user.id }, c.req.valid('param').id)
    return c.body(null, 204)
  })
