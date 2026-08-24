import { PROBLEM_CONTENT_TYPE, type Problem } from '@app/shared'
import type { Context, ErrorHandler } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { ZodError } from 'zod'
import { ApiError } from './errors'

function toProblemFromZod(err: ZodError, instance: string, requestId?: string): Problem {
  return {
    type: 'about:blank',
    title: 'Unprocessable Entity',
    status: 422,
    code: 'validation_failed',
    detail: 'One or more fields are invalid',
    errors: err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
      code: issue.code,
    })),
    instance,
    requestId,
  }
}

function toProblemFromHttp(err: HTTPException, instance: string, requestId?: string): Problem {
  return {
    type: 'about:blank',
    title: err.message || 'HTTP Error',
    status: err.status,
    code: `http_${err.status}`,
    detail: err.message,
    instance,
    requestId,
  }
}

function getRequestId(c: Context): string | undefined {
  return (c.get('requestId') as string | undefined) ?? c.req.header('x-request-id')
}

// Central error → RFC 7807 Problem+JSON translator. Register once via
// `app.onError(problemErrorHandler(...))`. `onUnhandledError` is optional so
// this package has no hard dependency on a logging implementation — wire
// packages/core-obs's logger (or console.error) through it if you want
// unhandled (non-ApiError) errors logged.
export function problemErrorHandler(
  onUnhandledError?: (err: unknown, requestId: string | undefined) => void,
): ErrorHandler {
  return (err, c) => {
    const instance = c.req.path
    const requestId = getRequestId(c)
    let problem: Problem

    if (err instanceof ApiError) {
      problem = err.toProblem(instance, requestId)
    } else if (err instanceof ZodError) {
      problem = toProblemFromZod(err, instance, requestId)
    } else if (err instanceof HTTPException) {
      problem = toProblemFromHttp(err, instance, requestId)
    } else {
      onUnhandledError?.(err, requestId)
      problem = {
        type: 'about:blank',
        title: 'Internal Server Error',
        status: 500,
        code: 'internal_error',
        detail: 'Unexpected error',
        instance,
        requestId,
      }
    }

    c.header('content-type', PROBLEM_CONTENT_TYPE)
    return c.json(problem, problem.status as 400)
  }
}
