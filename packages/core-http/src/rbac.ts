import type { Context, MiddlewareHandler } from 'hono'
import { ApiErrors } from './errors'
import type { AuthVariables } from './session'

type Env<User, Session> = { Variables: AuthVariables<User, Session> }

// Session + user must exist, or this throws 401. `extraCheck` lets the app
// layer bolt on a domain-specific gate (e.g. "user must not be mid a forced
// password change") without this package knowing anything about that domain —
// see AGENTS.md > Module pattern for where that wiring lives.
export function requireAuth<User, Session>(
  extraCheck?: (user: User, c: Context<Env<User, Session>>) => void | Promise<void>,
): MiddlewareHandler<Env<User, Session>> {
  return async (c, next) => {
    const user = c.get('user')
    const session = c.get('session')
    if (!user || !session) throw ApiErrors.unauthorized()
    if (extraCheck) await extraCheck(user, c)
    await next()
  }
}
