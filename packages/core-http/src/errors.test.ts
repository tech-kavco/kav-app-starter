import { describe, expect, it } from 'bun:test'
import { ApiError, ApiErrors } from './errors'

describe('ApiErrors', () => {
  it('notFound interpolates the resource name into detail', () => {
    const err = ApiErrors.notFound('Task')
    expect(err.status).toBe(404)
    expect(err.code).toBe('not_found')
    expect(err.detail).toBe('Task not found')
  })

  it('forbidden defaults to a generic detail message', () => {
    const err = ApiErrors.forbidden()
    expect(err.status).toBe(403)
    expect(err.detail).toBe('Insufficient permission')
  })

  it('unprocessable carries the field errors through', () => {
    const err = ApiErrors.unprocessable([{ path: 'email', message: 'Invalid email' }])
    expect(err.status).toBe(422)
    expect(err.errors).toEqual([{ path: 'email', message: 'Invalid email' }])
  })

  it('internal preserves the original cause without leaking it into detail', () => {
    const cause = new Error('db connection refused')
    const err = ApiErrors.internal(cause)
    expect(err.status).toBe(500)
    expect(err.detail).toBe('Unexpected error')
    expect(err.cause).toBe(cause)
  })
})

describe('ApiError.toProblem', () => {
  it('produces an RFC 7807 shape carrying instance and requestId', () => {
    const err = ApiErrors.conflict('Cannot move a task from "done" to "todo"')
    const problem = err.toProblem('/api/task/123/status', 'req-1')
    expect(problem).toEqual({
      type: 'about:blank',
      title: 'Conflict',
      status: 409,
      code: 'conflict',
      detail: 'Cannot move a task from "done" to "todo"',
      errors: undefined,
      instance: '/api/task/123/status',
      requestId: 'req-1',
    })
  })

  it('is a real Error instance, so it composes with try/catch and instanceof checks', () => {
    const err = ApiErrors.badRequest('bad input')
    expect(err).toBeInstanceOf(Error)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.message).toBe('bad input')
  })
})
