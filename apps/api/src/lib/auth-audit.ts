import type { RecordAuditInput } from '@app/core-audit'
import type { AuditAction } from '@app/shared'
import { createAuthMiddleware } from 'better-auth/api'
import { recordAudit } from './audit'

// Audit wiring for authentication. Login does not flow through a domain
// service (better-auth owns the /sign-in handler), so the "one audit event
// per state-changing action" rule (see AGENTS.md > Audit trail) is satisfied
// here, via better-auth's `hooks.after`. Successful and failed sign-ins are
// security events worth logging.
//
// Why the after-hook sees failures too: better-auth catches an APIError thrown
// by the sign-in handler and surfaces it as `ctx.context.returned`, then still
// runs the after-hooks. So a rejected login reaches us with `newSession` still
// null — that absence IS the failure signal.

// Email/password sign-in endpoint path, relative to better-auth's basePath.
const SIGN_IN_EMAIL_PATH = '/sign-in/email'

// Change-password endpoint path, relative to better-auth's basePath.
const CHANGE_PASSWORD_PATH = '/change-password'

// Minimal structural view of the better-auth endpoint context we read from.
// Kept narrow so `buildLoginAuditInput` stays pure and unit-testable without
// constructing a real auth context.
export interface LoginHookContext {
  path: string
  body?: { email?: unknown } | null
  context?: {
    newSession?: {
      user?: { id?: string } | null
    } | null
    returned?: unknown
  } | null
}

function attemptedEmail(ctx: LoginHookContext): string | null {
  const email = ctx.body?.email
  return typeof email === 'string' ? email : null
}

// Best-effort, non-sensitive failure reason. A thrown APIError surfaces as
// `ctx.context.returned` carrying a `.status` string (e.g. "UNAUTHORIZED",
// "BAD_REQUEST"). We never store the raw message — the status is enough to
// triage brute-force vs. unverified-email patterns without leaking whether
// the email exists (better-auth returns a generic message by design).
function failureReason(returned: unknown): string | null {
  if (returned && typeof returned === 'object' && 'status' in returned) {
    const status = (returned as { status?: unknown }).status
    if (typeof status === 'string') return status
  }
  return null
}

// Map a sign-in endpoint context to the audit event it should emit, or null
// if this isn't a sign-in request. Exported for unit testing; the hook below
// feeds the result to recordAudit, which masks PII (the attempted email) and
// fills Who/Where (IP, User-Agent, requestId) from the request-scoped
// audit context.
export function buildLoginAuditInput(ctx: LoginHookContext): RecordAuditInput<AuditAction> | null {
  if (ctx.path !== SIGN_IN_EMAIL_PATH) return null

  const user = ctx.context?.newSession?.user
  if (user?.id) {
    return {
      action: 'auth.login_succeeded',
      entityType: 'user',
      entityId: user.id,
      // The request-context actor is null pre-login; name the user who just
      // authenticated as the actor of their own login.
      actorUserId: user.id,
      metadata: null,
    }
  }

  return {
    action: 'auth.login_failed',
    entityType: 'user',
    // No trusted user id on a failed attempt — keep the actor anonymous.
    entityId: null,
    actorUserId: null,
    // `email` is masked by recordAudit (maskMetadata: `email` key → maskEmail),
    // so the log can correlate attempts without storing the raw address.
    metadata: { email: attemptedEmail(ctx), reason: failureReason(ctx.context?.returned) },
  }
}

// Minimal structural view of the better-auth endpoint context for the
// change-password endpoint. The actor is picked up automatically by the
// audit-context middleware from the request's session cookie, so this only
// needs enough to detect success.
export interface PasswordChangeHookContext {
  path: string
  context?: {
    returned?: unknown
  } | null
}

// On success the endpoint returns `{ token, user }` (see better-auth's
// changePassword handler); on failure (wrong current password, too
// short/long) it throws an APIError, surfaced the same way sign-in failures
// are — as `ctx.context.returned` with a `.status` string, no `.user`.
function changedUserId(ctx: PasswordChangeHookContext): string | null {
  const returned = ctx.context?.returned
  if (returned && typeof returned === 'object' && 'user' in returned) {
    const user = (returned as { user?: unknown }).user
    if (user && typeof user === 'object' && 'id' in user) {
      const id = (user as { id?: unknown }).id
      if (typeof id === 'string') return id
    }
  }
  return null
}

// Map a change-password endpoint context to the audit event it should emit,
// or null if this isn't a change-password request or the attempt failed (a
// failed attempt changes no state, so it isn't an audited action — see
// AGENTS.md > Audit trail). Exported for unit testing.
export function buildPasswordChangeAuditInput(
  ctx: PasswordChangeHookContext,
): RecordAuditInput<AuditAction> | null {
  if (ctx.path !== CHANGE_PASSWORD_PATH) return null

  const userId = changedUserId(ctx)
  if (!userId) return null

  return {
    action: 'auth.password_changed',
    entityType: 'user',
    entityId: userId,
    metadata: null,
  }
}

// better-auth `hooks.after` middleware. Wrapped in try/catch so an unexpected
// context shape can never break authentication: recordAudit already swallows
// insert failures, this guards the mapping itself.
export const authAuditAfterHook = createAuthMiddleware(async (ctx) => {
  try {
    const loginInput = buildLoginAuditInput(ctx as unknown as LoginHookContext)
    if (loginInput) await recordAudit(loginInput)

    const passwordChangeInput = buildPasswordChangeAuditInput(
      ctx as unknown as PasswordChangeHookContext,
    )
    if (passwordChangeInput) await recordAudit(passwordChangeInput)
  } catch {
    // recordAudit already logs its own failures; a mapping error here must
    // never break authentication.
  }
})
