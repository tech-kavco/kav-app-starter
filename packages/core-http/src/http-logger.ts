import type { MiddlewareHandler } from 'hono'

export type HttpLogFields = {
  method: string
  path: string
  status: number
  durationMs: number
  requestId: string | undefined
}

const DEFAULT_SKIP_PATHS = ['/api/health', '/metrics']

// Logs one line per request. `log` is injected so this package has no hard
// dependency on a logging implementation — wire packages/core-obs's logger
// through it.
export function httpLogger(
  log: (fields: HttpLogFields) => void,
  options: { skipPaths?: Iterable<string> } = {},
): MiddlewareHandler {
  const skip = new Set(options.skipPaths ?? DEFAULT_SKIP_PATHS)
  return async (c, next) => {
    if (skip.has(c.req.path)) return next()
    const start = Date.now()
    try {
      await next()
    } finally {
      log({
        method: c.req.method,
        path: c.req.path,
        status: c.res?.status ?? 500,
        durationMs: Date.now() - start,
        requestId: c.get('requestId') as string | undefined,
      })
    }
  }
}
