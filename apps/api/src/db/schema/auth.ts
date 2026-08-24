import { newUuid } from '@app/shared'
import { boolean, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { users } from './users'

export const sessions = pgTable(
  'sessions',
  {
    id: uuid().primaryKey().$defaultFn(newUuid),
    userId: uuid()
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    token: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ipAddress: text(),
    userAgent: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('sessions_user_id_idx').on(t.userId),
    index('sessions_expires_at_idx').on(t.expiresAt),
  ],
)

export const accounts = pgTable(
  'accounts',
  {
    id: uuid().primaryKey().$defaultFn(newUuid),
    userId: uuid()
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('accounts_user_id_idx').on(t.userId),
    index('accounts_provider_account_idx').on(t.providerId, t.accountId),
  ],
)

export const verifications = pgTable(
  'verifications',
  {
    id: uuid().primaryKey().$defaultFn(newUuid),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('verifications_identifier_idx').on(t.identifier),
    index('verifications_expires_at_idx').on(t.expiresAt),
  ],
)

// MCP OAuth provider tables (better-auth's `mcp`/`oidc-provider` plugin —
// see docs/MCP.md > OAuth flow). Column/table names and FK targets
// (clientId columns reference oauthApplications.clientId, not .id — that's
// the field the plugin actually looks clients up by) confirmed against the
// plugin's own runtime via `bunx @better-auth/cli generate`, then adapted to
// this repo's uuid-pk-with-newUuid() convention (the CLI's generic output
// defaults every id to plain text). clientId/clientSecret/accessToken/
// refreshToken stay text — the plugin generates those itself as random
// strings, not through generateId().
export const oauthApplications = pgTable(
  'oauth_applications',
  {
    id: uuid().primaryKey().$defaultFn(newUuid),
    name: text(),
    icon: text(),
    metadata: text(),
    clientId: text().unique(),
    clientSecret: text(),
    redirectUrls: text(),
    type: text(),
    disabled: boolean().default(false),
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp({ withTimezone: true }),
    updatedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('oauth_applications_user_id_idx').on(t.userId)],
)

export const oauthAccessTokens = pgTable(
  'oauth_access_tokens',
  {
    id: uuid().primaryKey().$defaultFn(newUuid),
    accessToken: text().unique(),
    refreshToken: text().unique(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    clientId: text().references(() => oauthApplications.clientId, { onDelete: 'cascade' }),
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    scopes: text(),
    createdAt: timestamp({ withTimezone: true }),
    updatedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('oauth_access_tokens_client_id_idx').on(t.clientId),
    index('oauth_access_tokens_user_id_idx').on(t.userId),
  ],
)

export const oauthConsents = pgTable(
  'oauth_consents',
  {
    id: uuid().primaryKey().$defaultFn(newUuid),
    clientId: text().references(() => oauthApplications.clientId, { onDelete: 'cascade' }),
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    scopes: text(),
    createdAt: timestamp({ withTimezone: true }),
    updatedAt: timestamp({ withTimezone: true }),
    consentGiven: boolean(),
  },
  (t) => [
    index('oauth_consents_client_id_idx').on(t.clientId),
    index('oauth_consents_user_id_idx').on(t.userId),
  ],
)

export type OauthApplication = typeof oauthApplications.$inferSelect
export type OauthAccessToken = typeof oauthAccessTokens.$inferSelect
export type OauthConsent = typeof oauthConsents.$inferSelect

export type Session = typeof sessions.$inferSelect
export type Account = typeof accounts.$inferSelect
export type Verification = typeof verifications.$inferSelect
