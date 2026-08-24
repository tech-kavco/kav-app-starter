import { STATUS_ORDER } from '@app/shared'
import { and, desc, eq, ilike, isNull, or, type SQL, sql } from 'drizzle-orm'
import { project, task, taskAttachment, userRole, users } from '../../db/schema'
import { db } from '../../lib/db'
import { escapeLikeTerm } from '../../lib/like'

// Built from packages/shared's STATUS_ORDER (the one place this order is
// decided — see that file's comment) rather than a hand-copied CASE, so the
// list/board's default ordering can never drift out of sync with it.
const statusRankExpr = sql`case ${task.status} ${sql.join(
  STATUS_ORDER.map((status, rank) => sql`when ${status} then ${rank}`),
  sql` `,
)} else ${STATUS_ORDER.length} end`

const taskColumns = {
  id: task.id,
  projectId: task.projectId,
  parentTaskId: task.parentTaskId,
  number: task.number,
  title: task.title,
  description: task.description,
  status: task.status,
  priority: task.priority,
  size: task.size,
  sortKey: task.sortKey,
  ownerId: task.ownerId,
  assigneeId: task.assigneeId,
  contactName: task.contactName,
  contactEmail: task.contactEmail,
  contactPhone: task.contactPhone,
  dueAt: task.dueAt,
  pickedForToday: task.pickedForToday,
  createdAt: task.createdAt,
  updatedAt: task.updatedAt,
}

export type TaskListFilter = {
  status?: string
  priority?: string
  size?: string
  assigneeId?: string
  projectId?: string
  parentTaskId?: string
  q?: string
  includeSubtasks?: boolean
}

export async function listTasks(filter: TaskListFilter) {
  const conditions: (SQL | undefined)[] = [isNull(task.deletedAt)]
  if (filter.status) conditions.push(eq(task.status, filter.status))
  if (filter.priority) conditions.push(eq(task.priority, filter.priority))
  if (filter.size) conditions.push(eq(task.size, filter.size))
  if (filter.assigneeId) conditions.push(eq(task.assigneeId, filter.assigneeId))
  if (filter.projectId) conditions.push(eq(task.projectId, filter.projectId))
  if (filter.q) conditions.push(ilike(task.title, `%${escapeLikeTerm(filter.q)}%`))
  // An explicit parentTaskId filter IS asking for that parent's children —
  // includeSubtasks only matters for the default "no parent specified" case,
  // where sub-tasks are excluded unless asked for (see AGENTS.md's example
  // module doc and docs/plans/task-module.md §2.3 on why: without this, a
  // 13-task list renders as 25 rows).
  if (filter.parentTaskId) {
    conditions.push(eq(task.parentTaskId, filter.parentTaskId))
  } else if (!filter.includeSubtasks) {
    conditions.push(isNull(task.parentTaskId))
  }

  return db
    .select(taskColumns)
    .from(task)
    .where(and(...conditions))
    .orderBy(statusRankExpr, task.sortKey)
}

export async function findTaskById(id: string) {
  const [row] = await db
    .select(taskColumns)
    .from(task)
    .where(and(eq(task.id, id), isNull(task.deletedAt)))
    .limit(1)
  return row ?? null
}

// PII (Tier A: contactEmail/contactPhone) — must go through these named
// methods. No inline db.select().where() on these columns in
// *.service.ts/*.routes.ts/web. See AGENTS.md > PII access.
export async function findTasksByContactEmail(email: string) {
  return db
    .select()
    .from(task)
    .where(and(eq(task.contactEmail, email), isNull(task.deletedAt)))
}

export async function findTasksByContactPhone(phone: string) {
  return db
    .select()
    .from(task)
    .where(and(eq(task.contactPhone, phone), isNull(task.deletedAt)))
}

// Allocates the next human-readable number from the project's counter and
// inserts the task in the same transaction, so two concurrent creates in the
// same project can never receive the same number — see
// docs/plans/task-module.md §2.4. `projectId` is nullable: a task with no
// project gets `number = null` and is referenced by title alone. Kept in
// this file (not split across task.repo.ts/project.repo.ts with a shared
// `tx` handle) since the counter bump and the insert both belong to the
// task side of the relationship.
export async function createTaskWithNumber(
  input: Omit<typeof task.$inferInsert, 'number'> & { projectId: string | null },
) {
  return db.transaction(async (tx) => {
    let number: number | null = null
    if (input.projectId) {
      const [p] = await tx
        .update(project)
        .set({ taskCounter: sql`${project.taskCounter} + 1` })
        .where(eq(project.id, input.projectId))
        .returning({ n: project.taskCounter })
      if (!p) throw new Error(`project ${input.projectId} not found`)
      number = p.n
    }
    const [row] = await tx
      .insert(task)
      .values({ ...input, number })
      .returning()
    if (!row) throw new Error('insert returned no row')
    return row
  })
}

// The current last sortKey among (non-deleted) tasks in a given status —
// used to place a newly-created task at the end of its column.
export async function findMaxSortKeyForStatus(status: string): Promise<string | null> {
  const [row] = await db
    .select({ sortKey: task.sortKey })
    .from(task)
    .where(and(eq(task.status, status), isNull(task.deletedAt)))
    .orderBy(desc(task.sortKey))
    .limit(1)
  return row?.sortKey ?? null
}

// Does this task currently have any (non-deleted) children? Guards the
// "one level only" invariant from the child side — see
// task.service.ts's assertSubtaskDepth().
export async function hasChildren(taskId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: task.id })
    .from(task)
    .where(and(eq(task.parentTaskId, taskId), isNull(task.deletedAt)))
    .limit(1)
  return !!row
}

// Moving a task to a different project (or into/out of "no project")
// re-allocates its number fresh in the destination — see
// docs/plans/task-module.md §2.4: numbers are never reused, and the old
// number could already be taken in the destination project (the
// unique(projectId, number) index would reject a raw carry-over). Cascades
// to every child, since a sub-task can't be moved independently of its
// parent (§2.3) — all in one transaction so a partial move can't happen.
export async function reparentTask(taskId: string, newProjectId: string | null) {
  return db.transaction(async (tx) => {
    async function moveOne(id: string) {
      let number: number | null = null
      if (newProjectId) {
        const [p] = await tx
          .update(project)
          .set({ taskCounter: sql`${project.taskCounter} + 1` })
          .where(eq(project.id, newProjectId))
          .returning({ n: project.taskCounter })
        if (!p) throw new Error(`project ${newProjectId} not found`)
        number = p.n
      }
      const [row] = await tx
        .update(task)
        .set({ projectId: newProjectId, number, updatedAt: new Date() })
        .where(eq(task.id, id))
        .returning()
      if (!row) throw new Error(`task ${id} not found`)
      return row
    }

    const updated = await moveOne(taskId)
    const children = await tx
      .select({ id: task.id })
      .from(task)
      .where(and(eq(task.parentTaskId, taskId), isNull(task.deletedAt)))
    for (const child of children) {
      await moveOne(child.id)
    }
    return updated
  })
}

export async function updateTask(id: string, input: Partial<typeof task.$inferInsert>) {
  const [row] = await db
    .update(task)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(task.id, id))
    .returning()
  return row ?? null
}

export async function softDeleteTask(id: string): Promise<void> {
  await db.update(task).set({ deletedAt: new Date() }).where(eq(task.id, id))
}

// The two neighbours' sortKeys for a drag-and-drop move — see
// task.service.ts's moveTask() and packages/shared's order-key.ts.
export async function findSortKeys(
  ids: (string | null | undefined)[],
): Promise<Map<string, string>> {
  const realIds = ids.filter((id): id is string => !!id)
  if (realIds.length === 0) return new Map()
  const rows = await db
    .select({ id: task.id, sortKey: task.sortKey })
    .from(task)
    .where(and(isNull(task.deletedAt), or(...realIds.map((id) => eq(task.id, id)))))
  return new Map(rows.map((r) => [r.id, r.sortKey]))
}

export async function createAttachment(input: typeof taskAttachment.$inferInsert) {
  // A single-row insert() always returns exactly one row (or throws).
  const [row] = await db.insert(taskAttachment).values(input).returning()
  if (!row) throw new Error('insert returned no row')
  return row
}

export async function listAttachmentsByTask(taskId: string) {
  return db
    .select()
    .from(taskAttachment)
    .where(eq(taskAttachment.taskId, taskId))
    .orderBy(desc(taskAttachment.createdAt))
}

export async function findAttachmentByFileUrl(fileUrl: string) {
  const [row] = await db
    .select()
    .from(taskAttachment)
    .where(eq(taskAttachment.fileUrl, fileUrl))
    .limit(1)
  return row ?? null
}

// Assignee resolution for the MCP write path (mcp/resolve.ts) — a model
// knows an email, not a uuid. Lives here (not a dedicated "user" module,
// which this app doesn't have) because assigning a task is the actual
// consumer; `users.email` isn't domain PII in the AGENTS.md sense (it's the
// auth system's own directory, same boundary `effectiveRole()`/`userRoles()`
// already cross without a repo indirection).
export async function findUserByEmail(email: string) {
  const [row] = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.email, email))
    .limit(1)
  return row ?? null
}

// Users holding any active role — the assignee/owner
// picker for task_reference (mcp/task-reference.ts). Revoked-role users are
// excluded; a user holding two roles is deduplicated by grouping.
export async function listMembers() {
  return db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .innerJoin(userRole, and(eq(userRole.userId, users.id), isNull(userRole.revokedAt)))
    .groupBy(users.id, users.name, users.email)
    .orderBy(users.name)
}
