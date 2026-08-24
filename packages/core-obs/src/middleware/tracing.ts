import { context, propagation, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api'
import type { MiddlewareHandler } from 'hono'
import { tracer } from '../tracer'

const SKIP_PATHS = new Set(['/api/health', '/metrics'])

export function tracingMiddleware(): MiddlewareHandler {
  return async (c, next) => {
    if (SKIP_PATHS.has(c.req.path)) return next()

    const extractedContext = propagation.extract(context.active(), {
      get: (_carrier: unknown, key: string) => c.req.header(key),
      keys: () => [],
    })

    const span = tracer.startSpan(
      `${c.req.method} ${c.req.routePath ?? c.req.path}`,
      {
        kind: SpanKind.SERVER,
        attributes: {
          'http.method': c.req.method,
          'http.url': c.req.url,
          'http.target': c.req.path,
          'http.host': c.req.header('host') ?? '',
        },
      },
      extractedContext,
    )

    const ctx = trace.setSpan(extractedContext, span)

    try {
      await context.with(ctx, next)
      const status = c.res?.status ?? 200
      span.setAttribute('http.status_code', status)
      if (status >= 500) span.setStatus({ code: SpanStatusCode.ERROR })
    } catch (err) {
      span.setStatus({ code: SpanStatusCode.ERROR })
      span.recordException(err as Error)
      throw err
    } finally {
      span.end()
    }
  }
}
