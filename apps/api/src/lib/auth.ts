import { logger } from '@app/core-obs'
import { newUuid } from '@app/shared'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { mcp } from 'better-auth/plugins'
import * as schema from '../db/schema'
import { authAuditAfterHook } from './auth-audit'
import { db } from './db'

const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:5173'
const apiBaseUrl = process.env.BETTER_AUTH_URL ?? 'http://localhost:3000'
const secret = process.env.BETTER_AUTH_SECRET

if (!secret) {
  throw new Error('BETTER_AUTH_SECRET env var is required')
}

const disableSignUp = process.env.BETTER_AUTH_DISABLE_SIGNUP === 'true'

export const auth = betterAuth({
  baseURL: apiBaseUrl,
  basePath: '/api/auth',
  secret,
  trustedOrigins: [webOrigin],
  logger: {
    log(level, message, ...args) {
      const extra = args.length === 1 ? args[0] : args.length > 1 ? args : undefined
      if (level === 'error') {
        const err = extra instanceof Error ? extra : undefined
        const fields =
          extra !== undefined && !(extra instanceof Error) ? { details: extra } : undefined
        logger.error(message, err, fields)
      } else {
        const fields = extra !== undefined ? { details: extra } : undefined
        logger[level](message, fields)
      }
    },
  },
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: {
      ...schema,
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
    usePlural: true,
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: true,
  },
  rateLimit: {
    // Disabled only under NODE_ENV=test (set by test:integration — see
    // package.json). The integration suite drives many sign-ups/sign-ins in
    // rapid succession from a single process; disabling here, never in
    // dev/production, keeps that a test-infra concern instead of a reason to
    // weaken a real security control.
    enabled: process.env.NODE_ENV !== 'test',
    window: 10,
    max: 5,
    customRules: {
      // Harden the email/password sign-in path against sustained brute-force
      // beyond better-auth's default burst rule.
      '/sign-in/email': { window: 300, max: 10 },
    },
  },
  session: {
    // 30-day rolling session: expiresAt is pushed out by another 30 days
    // once per updateAge window as long as the user keeps making requests,
    // so an idle session still dies 30 days after its last activity.
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
    cookieCache: {
      enabled: true,
      maxAge: 60 * 5,
    },
  },
  advanced: {
    cookiePrefix: 'app',
    useSecureCookies: process.env.NODE_ENV === 'production',
    defaultCookieAttributes: {
      sameSite: 'lax',
    },
    database: {
      generateId: () => newUuid(),
    },
  },
  hooks: {
    // Emit one audit event per sign-in (success or failure). Runs inside the
    // request-scoped audit context, so Who/Where is captured automatically.
    after: authAuditAfterHook,
  },
  plugins: [
    // Interactive "connect" flow for MCP clients (Claude Code, claude.ai) —
    // see docs/MCP.md > OAuth flow. This is additive: apps/api/src/mcp/auth.ts
    // still accepts the plain bearer tokens from `mcp:create-token` too, for
    // scripted/headless use. No `jwt` plugin needed — without `useJWTPlugin`,
    // id_token is HS256-signed with the OAuth client's own secret, not a
    // shared JWKS keypair.
    mcp({
      loginPage: `${webOrigin}/login`,
      oidcConfig: {
        loginPage: `${webOrigin}/login`,
        consentPage: `${webOrigin}/oauth/consent`,
        allowDynamicClientRegistration: true,
        requirePKCE: true,
        // Library defaults are a 1h access token and a refresh token that's
        // only issued when the client explicitly requests the
        // `offline_access` scope. Claude.ai's MCP connector doesn't
        // guarantee that, so a client that never gets a refresh token dies
        // after 1h with no way to renew except a full user-facing
        // reconnect/reauth. Long-lived tokens here match this app's
        // established long-lived-session philosophy (30-day web session,
        // non-expiring mcp:create-token bearer tokens).
        defaultScope: 'openid offline_access',
        accessTokenExpiresIn: 60 * 60 * 24 * 30,
        refreshTokenExpiresIn: 60 * 60 * 24 * 90,
      },
    }),
  ],
})

export type Auth = typeof auth
export type AuthSession = typeof auth.$Infer.Session.session
export type AuthUser = typeof auth.$Infer.Session.user
