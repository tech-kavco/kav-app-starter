import { newUuid } from '@app/shared'
import {
  type AnyPgColumn,
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { project } from './project'
import { users } from './users'

// See docs/plans/task-module.md for the full design. Project > Task >
// Sub-task (one level, via parentTaskId), a five-state status with free
// transitions, and manual ordering via a fractional sortKey (see
// packages/shared's order-key.ts).
export const task = pgTable(
  'task',
  {
    id: uuid().primaryKey().$defaultFn(newUuid),
    projectId: uuid().references(() => project.id, { onDelete: 'set null' }),
    // One level only — enforced in task.service.ts's assertSubtaskDepth(),
    // not at the DB level (a CHECK constraint can't see the parent's own
    // parentTaskId).
    parentTaskId: uuid().references((): AnyPgColumn => task.id, { onDelete: 'set null' }),
    // Human-readable identifier scope (HOME-12) — allocated from
    // project.taskCounter inside the insert transaction, see
    // task.repo.ts's createTaskWithNumber(). Null for tasks with no project.
    number: integer(),
    title: text().notNull(),
    description: text(),
    status: text().notNull().default('todo'), // see packages/shared taskStatus
    priority: text().notNull().default('medium'), // see packages/shared taskPriority
    // T-shirt size estimate — nullable: unlike priority there is no "none"
    // sentinel, a task simply hasn't been sized yet. No DB-level default —
    // task.service.ts's createTask() supplies 'm' when the caller omits
    // size, same as it does for priority, so this column's own default
    // would never actually be exercised. See packages/shared taskSize.
    size: text(),
    // Fractional index for manual (drag-and-drop) ordering — see
    // packages/shared's order-key.ts. '0' is a sentinel placeholder only,
    // needed to satisfy NOT NULL on the ALTER TABLE ADD COLUMN for
    // pre-existing rows — order-key.ts's algorithm never generates a key
    // ending in '0' (see its ZERO/trailing-digit rule), so this value can
    // never collide with a real computed key, which makes "still has the
    // placeholder" unambiguous when checking backfill progress. Every
    // insert going through task.service.ts always supplies a real computed
    // key, and the backfill-task-schema.ts script overwrites this default
    // on every pre-existing row.
    sortKey: text().notNull().default('0'),
    ownerId: uuid()
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    assigneeId: uuid().references(() => users.id, { onDelete: 'set null' }),
    // Tier A PII — see AGENTS.md > PII access. Read/write only via named
    // methods in task.repo.ts (findTasksByContactEmail/findTasksByContactPhone).
    contactName: text(),
    contactEmail: text(),
    contactPhone: text(),
    dueAt: timestamp({ withTimezone: true }),
    // Manual daily pickup, independent of dueAt — see lib/task-due.ts on the
    // web side. Not date-scoped: a picked task stays surfaced across days
    // until finished or un-picked, since "didn't get to it" is itself
    // useful signal rather than something that should silently vanish at
    // midnight.
    pickedForToday: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    // Soft delete: excluded from all reads via a `deletedAt is null` guard in
    // the repo — see AGENTS.md's audit-trail rule (delete emits an event,
    // never a hard DELETE, so the audit log's entityId stays resolvable).
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('task_owner_idx').on(t.ownerId),
    index('task_assignee_idx').on(t.assigneeId),
    index('task_status_idx').on(t.status),
    index('task_project_status_idx').on(t.projectId, t.status),
    index('task_parent_idx').on(t.parentTaskId),
    index('task_sort_key_idx').on(t.sortKey),
    // NULL is never equal to NULL for Postgres uniqueness, so tasks with no
    // project (both projectId and number null) never collide with each
    // other here.
    uniqueIndex('task_project_number_idx').on(t.projectId, t.number),
  ],
)

export type TaskRow = typeof task.$inferSelect
export type NewTaskRow = typeof task.$inferInsert

export const taskAttachment = pgTable(
  'task_attachment',
  {
    id: uuid().primaryKey().$defaultFn(newUuid),
    taskId: uuid()
      .references(() => task.id, { onDelete: 'cascade' })
      .notNull(),
    fileName: text().notNull(),
    fileUrl: text().notNull(),
    uploadedBy: uuid()
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('task_attachment_task_idx').on(t.taskId)],
)

export type TaskAttachmentRow = typeof taskAttachment.$inferSelect
export type NewTaskAttachmentRow = typeof taskAttachment.$inferInsert

// Free text can carry personal data — see AGENTS.md > PII access ("default
// to Tier A if unsure"). Read/write only via task-comment.repo.ts.
export const taskComment = pgTable(
  'task_comment',
  {
    id: uuid().primaryKey().$defaultFn(newUuid),
    taskId: uuid()
      .references(() => task.id, { onDelete: 'cascade' })
      .notNull(),
    authorId: uuid()
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    body: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('task_comment_task_idx').on(t.taskId)],
)

export type TaskCommentRow = typeof taskComment.$inferSelect
export type NewTaskCommentRow = typeof taskComment.$inferInsert
