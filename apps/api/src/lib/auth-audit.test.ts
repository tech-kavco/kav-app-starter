import { describe, expect, it } from 'bun:test'
import {
  buildLoginAuditInput,
  buildPasswordChangeAuditInput,
  type LoginHookContext,
  type PasswordChangeHookContext,
} from './auth-audit'

describe('buildLoginAuditInput', () => {
  it('returns null for a non-sign-in path', () => {
    expect(buildLoginAuditInput({ path: '/sign-out' })).toBeNull()
  })

  it('maps a successful sign-in to auth.login_succeeded', () => {
    const ctx: LoginHookContext = {
      path: '/sign-in/email',
      body: { email: 'user@example.com' },
      context: { newSession: { user: { id: 'user-1' } } },
    }
    expect(buildLoginAuditInput(ctx)).toEqual({
      action: 'auth.login_succeeded',
      entityType: 'user',
      entityId: 'user-1',
      actorUserId: 'user-1',
      metadata: null,
    })
  })

  it('maps a failed sign-in to auth.login_failed with a masked-later email', () => {
    const ctx: LoginHookContext = {
      path: '/sign-in/email',
      body: { email: 'user@example.com' },
      context: { newSession: null, returned: { status: 'UNAUTHORIZED' } },
    }
    expect(buildLoginAuditInput(ctx)).toEqual({
      action: 'auth.login_failed',
      entityType: 'user',
      entityId: null,
      actorUserId: null,
      metadata: { email: 'user@example.com', reason: 'UNAUTHORIZED' },
    })
  })

  it('falls back to a null reason when the thrown error carries no status', () => {
    const ctx: LoginHookContext = {
      path: '/sign-in/email',
      body: {},
      context: { newSession: null, returned: null },
    }
    const input = buildLoginAuditInput(ctx)
    expect(input?.metadata).toEqual({ email: null, reason: null })
  })
})

describe('buildPasswordChangeAuditInput', () => {
  it('returns null for a non-change-password path', () => {
    expect(buildPasswordChangeAuditInput({ path: '/sign-in/email' })).toBeNull()
  })

  it('maps a successful password change to auth.password_changed', () => {
    const ctx: PasswordChangeHookContext = {
      path: '/change-password',
      context: { returned: { token: null, user: { id: 'user-1' } } },
    }
    expect(buildPasswordChangeAuditInput(ctx)).toEqual({
      action: 'auth.password_changed',
      entityType: 'user',
      entityId: 'user-1',
      metadata: null,
    })
  })

  it('returns null for a failed attempt (thrown APIError, no user)', () => {
    const ctx: PasswordChangeHookContext = {
      path: '/change-password',
      context: { returned: { status: 'BAD_REQUEST', message: 'Invalid password' } },
    }
    expect(buildPasswordChangeAuditInput(ctx)).toBeNull()
  })
})
