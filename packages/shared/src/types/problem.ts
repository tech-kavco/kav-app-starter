// RFC 7807 Problem+JSON payload shape. Returned by the API error handler.

export const PROBLEM_CONTENT_TYPE = 'application/problem+json'

export type ProblemFieldError = {
  path: string
  message: string
  code?: string
}

export type Problem = {
  type: string
  title: string
  status: number
  code?: string
  detail?: string
  errors?: ProblemFieldError[]
  instance?: string
  requestId?: string
}
