import type { AppType } from '@app/api'
import { hc } from 'hono/client'
import { apiOrigin } from './api-base'

const baseUrl = `${apiOrigin}/api`

export const api = hc<AppType>(baseUrl, {
  init: { credentials: 'include' },
})

export type Api = typeof api
