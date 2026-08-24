import type { MiddlewareHandler } from 'hono'

export type AuthVariables<User, Session> = {
  user: User | null
  session: Session | null
  requestId: string
}

export type SessionResolver<User, Session> = (
  headers: Headers,
) => Promise<{ user: User; session: Session } | null>

// Resolves the caller's session on every request via an injected resolver
// (e.g. better-auth's `auth.api.getSession`), so this package has no hard
// dependency on a specific auth library.
export function attachSession<User, Session>(
  resolve: SessionResolver<User, Session>,
): MiddlewareHandler<{ Variables: AuthVariables<User, Session> }> {
  return async (c, next) => {
    const result = await resolve(c.req.raw.headers)
    c.set('user', result?.user ?? null)
    c.set('session', result?.session ?? null)
    await next()
  }
}
