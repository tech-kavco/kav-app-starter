import type { MiddlewareHandler } from 'hono'
import { httpRequestDuration, httpRequestsTotal } from '../metrics'

export const metricsCollector = (): MiddlewareHandler => async (c, next) => {
  const start = performance.now()
  await next()
  const durationSecs = (performance.now() - start) / 1000
  const route = c.req.routePath
  const labels = {
    method: c.req.method,
    route,
    status: String(c.res.status),
  }
  httpRequestsTotal.inc(labels)
  httpRequestDuration.observe(labels, durationSecs)
}
