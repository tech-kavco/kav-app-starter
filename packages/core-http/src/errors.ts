import { PROBLEM_CONTENT_TYPE, type Problem } from '@app/shared'
import { HTTPException } from 'hono/http-exception'

export type FieldError = {
  path: string
  message: string
  code?: string
}

export type ApiErrorOptions = {
  status: number
  code: string
  title: string
  detail?: string
  errors?: FieldError[]
  type?: string
  cause?: unknown
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly title: string
  readonly detail?: string
  readonly errors?: FieldError[]
  readonly type: string

  constructor(opts: ApiErrorOptions) {
    super(opts.detail ?? opts.title)
    this.name = 'ApiError'
    this.status = opts.status
    this.code = opts.code
    this.title = opts.title
    this.detail = opts.detail
    this.errors = opts.errors
    this.type = opts.type ?? 'about:blank'
    if (opts.cause !== undefined) (this as { cause?: unknown }).cause = opts.cause
  }

  toProblem(instance?: string, requestId?: string): Problem {
    return {
      type: this.type,
      title: this.title,
      status: this.status,
      code: this.code,
      detail: this.detail,
      errors: this.errors,
      instance,
      requestId,
    }
  }
}

export const ApiErrors = {
  badRequest: (detail?: string, errors?: FieldError[]) =>
    new ApiError({ status: 400, code: 'bad_request', title: 'Bad Request', detail, errors }),
  unauthorized: (detail = 'Authentication required') =>
    new ApiError({ status: 401, code: 'unauthorized', title: 'Unauthorized', detail }),
  forbidden: (detail = 'Insufficient permission') =>
    new ApiError({ status: 403, code: 'forbidden', title: 'Forbidden', detail }),
  // Distinct from plain forbidden — lets the client tell "you can't do this"
  // apart from "you must clear a precondition before doing anything" (e.g. a
  // forced password change).
  preconditionRequired: (detail: string) =>
    new ApiError({ status: 403, code: 'precondition_required', title: 'Forbidden', detail }),
  notFound: (resource: string) =>
    new ApiError({
      status: 404,
      code: 'not_found',
      title: 'Not Found',
      detail: `${resource} not found`,
    }),
  conflict: (detail: string) =>
    new ApiError({ status: 409, code: 'conflict', title: 'Conflict', detail }),
  unprocessable: (errors: FieldError[]) =>
    new ApiError({
      status: 422,
      code: 'validation_failed',
      title: 'Unprocessable Entity',
      detail: 'One or more fields are invalid',
      errors,
    }),
  rateLimited: () =>
    new ApiError({ status: 429, code: 'rate_limited', title: 'Too Many Requests' }),
  internal: (cause?: unknown) =>
    new ApiError({
      status: 500,
      code: 'internal_error',
      title: 'Internal Server Error',
      detail: 'Unexpected error',
      cause,
    }),
}

export { HTTPException, PROBLEM_CONTENT_TYPE }
