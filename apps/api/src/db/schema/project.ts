import { newUuid } from '@app/shared'
import { integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { users } from './users'

export const project = pgTable('project', {
  id: uuid().primaryKey().$defaultFn(newUuid),
  // Short prefix for the human-readable task identifier (HOME-12).
  // .unique() already creates an index — no separate index needed.
  key: text().notNull().unique(),
  name: text().notNull(),
  description: text(),
  status: text().notNull().default('planned'), // see packages/shared projectStatus
  leadId: uuid().references(() => users.id, { onDelete: 'set null' }),
  color: text().notNull().default('#6b7280'),
  targetDate: timestamp({ withTimezone: true }),
  // Incremented in the same transaction as each task insert — see
  // task.repo.ts's createTaskWithNumber(). Never reused after a delete.
  taskCounter: integer().notNull().default(0),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  archivedAt: timestamp({ withTimezone: true }),
})

export type ProjectRow = typeof project.$inferSelect
export type NewProjectRow = typeof project.$inferInsert
