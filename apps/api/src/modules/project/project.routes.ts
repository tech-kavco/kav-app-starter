import { type AuthVariables, requireAuth } from '@app/core-http'
import {
  createProjectInput,
  idParamSchema,
  listProjectQuery,
  updateProjectInput,
} from '@app/shared'
import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import type { AuthSession, AuthUser } from '../../lib/auth'
import * as service from './project.service'

export const projectRoutes = new Hono<{ Variables: AuthVariables<AuthUser, AuthSession> }>()
  .use('*', requireAuth<AuthUser, AuthSession>())
  .get('/', zValidator('query', listProjectQuery), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const rows = await service.listProjects({ id: user.id }, c.req.valid('query'))
    return c.json({ items: rows })
  })
  .get('/:id', zValidator('param', idParamSchema), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const row = await service.getProject({ id: user.id }, c.req.valid('param').id)
    return c.json(row)
  })
  .post('/', zValidator('json', createProjectInput), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const row = await service.createProject({ id: user.id }, c.req.valid('json'))
    return c.json(row, 201)
  })
  .patch(
    '/:id',
    zValidator('param', idParamSchema),
    zValidator('json', updateProjectInput),
    async (c) => {
      // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
      const user = c.get('user')!
      const row = await service.updateProject(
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
    await service.archiveProject({ id: user.id }, c.req.valid('param').id)
    return c.body(null, 204)
  })
