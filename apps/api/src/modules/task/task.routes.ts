import { ApiErrors, type AuthVariables, requireAuth } from '@app/core-http'
import { storage } from '@app/core-storage'
import {
  changeTaskStatusInput,
  createTaskCommentInput,
  createTaskInput,
  idParamSchema,
  listTaskQuery,
  moveTaskInput,
  updateTaskInput,
} from '@app/shared'
import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import type { AuthSession, AuthUser } from '../../lib/auth'
import * as service from './task.service'
import { taskCommentRoutes } from './task-comment.routes'
import * as commentService from './task-comment.service'

export const taskRoutes = new Hono<{ Variables: AuthVariables<AuthUser, AuthSession> }>()
  .use('*', requireAuth<AuthUser, AuthSession>())
  .get('/', zValidator('query', listTaskQuery), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const rows = await service.listTasks({ id: user.id }, c.req.valid('query'))
    return c.json({ items: rows })
  })
  .get('/:id', zValidator('param', idParamSchema), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const row = await service.getTask({ id: user.id }, c.req.valid('param').id)
    return c.json(row)
  })
  .post('/', zValidator('json', createTaskInput), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const row = await service.createTask({ id: user.id }, c.req.valid('json'))
    return c.json(row, 201)
  })
  .patch(
    '/:id',
    zValidator('param', idParamSchema),
    zValidator('json', updateTaskInput),
    async (c) => {
      // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
      const user = c.get('user')!
      const row = await service.updateTask(
        { id: user.id },
        c.req.valid('param').id,
        c.req.valid('json'),
      )
      return c.json(row)
    },
  )
  .post(
    '/:id/status',
    zValidator('param', idParamSchema),
    zValidator('json', changeTaskStatusInput),
    async (c) => {
      // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
      const user = c.get('user')!
      const row = await service.changeTaskStatus(
        { id: user.id },
        c.req.valid('param').id,
        c.req.valid('json'),
      )
      return c.json(row)
    },
  )
  .patch(
    '/:id/move',
    zValidator('param', idParamSchema),
    zValidator('json', moveTaskInput),
    async (c) => {
      // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
      const user = c.get('user')!
      const row = await service.moveTask(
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
    await service.deleteTask({ id: user.id }, c.req.valid('param').id)
    return c.body(null, 204)
  })
  .get('/:id/attachments', zValidator('param', idParamSchema), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const rows = await service.listAttachments({ id: user.id }, c.req.valid('param').id)
    return c.json({ items: rows })
  })
  .post('/:id/attachments', zValidator('param', idParamSchema), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const body = await c.req.parseBody()
    const file = body.file
    if (!(file instanceof File)) throw ApiErrors.badRequest('file field is required')
    const buffer = Buffer.from(await file.arrayBuffer())
    const row = await service.uploadAttachment(storage, { id: user.id }, c.req.valid('param').id, {
      name: file.name,
      buffer,
    })
    return c.json(row, 201)
  })
  .get('/:id/comments', zValidator('param', idParamSchema), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const rows = await commentService.listComments({ id: user.id }, c.req.valid('param').id)
    return c.json({ items: rows })
  })
  .post(
    '/:id/comments',
    zValidator('param', idParamSchema),
    zValidator('json', createTaskCommentInput),
    async (c) => {
      // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
      const user = c.get('user')!
      const row = await commentService.createComment(
        { id: user.id },
        c.req.valid('param').id,
        c.req.valid('json'),
      )
      return c.json(row, 201)
    },
  )
  .route('/comments', taskCommentRoutes)
