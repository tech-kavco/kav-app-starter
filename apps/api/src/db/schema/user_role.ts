import { newUuid } from '@app/shared'
import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { users } from './users'

// Role assignments — see AGENTS.md > Authorization. `roleCode` is a plain
// string column (validated app-side via the Zod `roleCode` enum in
// packages/shared), not a native Postgres ENUM, so registering a new role
// never needs a migration. Revocable rather than deletable: `revokedAt` null
// means active, set means the grant no longer applies — this preserves who
// held what role when, for the audit trail.
export const userRole = pgTable(
  'user_role',
  {
    id: uuid().primaryKey().$defaultFn(newUuid),
    userId: uuid()
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    roleCode: text().notNull(),
    assignedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('user_role_user_id_idx').on(t.userId)],
)

export type UserRole = typeof userRole.$inferSelect
export type NewUserRole = typeof userRole.$inferInsert
