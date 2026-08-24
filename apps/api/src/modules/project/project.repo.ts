import { and, eq, ilike, isNull, sql } from 'drizzle-orm'
import { project, task } from '../../db/schema'
import { db } from '../../lib/db'
import { escapeLikeTerm } from '../../lib/like'

export type ProjectListFilter = {
  status?: string
  includeArchived?: boolean
}

// "Open" = not done, not canceled, not deleted — the count that actually
// answers "how much is left". Counts every task in the project including
// sub-tasks: a sub-task is real work, so a project's progress shouldn't
// look further along than it is just because its work is nested one level.
const openTaskCountExpr = sql<number>`
  count(*) filter (where ${task.deletedAt} is null and ${task.status} not in ('done', 'canceled'))::int
`
const doneTaskCountExpr = sql<number>`
  count(*) filter (where ${task.deletedAt} is null and ${task.status} = 'done')::int
`

export async function listProjectSummaries(filter: ProjectListFilter) {
  const conditions = [
    filter.includeArchived ? undefined : isNull(project.archivedAt),
    filter.status ? eq(project.status, filter.status) : undefined,
  ].filter((c) => c !== undefined)

  const rows = await db
    .select({
      id: project.id,
      key: project.key,
      name: project.name,
      description: project.description,
      status: project.status,
      leadId: project.leadId,
      color: project.color,
      targetDate: project.targetDate,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
      archivedAt: project.archivedAt,
      openTaskCount: openTaskCountExpr,
      doneTaskCount: doneTaskCountExpr,
    })
    .from(project)
    .leftJoin(task, eq(task.projectId, project.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .groupBy(project.id)
    .orderBy(project.name)

  // done / (done + open) — canceled tasks drop out of the denominator
  // entirely (see docs/plans/task-module.md §3.4): abandoning a task
  // shouldn't make a project's progress number go down.
  return rows.map((row) => {
    const total = row.openTaskCount + row.doneTaskCount
    return { ...row, progress: total > 0 ? row.doneTaskCount / total : null }
  })
}

export async function findProjectById(id: string) {
  const [row] = await db.select().from(project).where(eq(project.id, id)).limit(1)
  return row ?? null
}

export async function findProjectByKey(key: string) {
  const [row] = await db.select().from(project).where(eq(project.key, key)).limit(1)
  return row ?? null
}

// Name-resolution helpers for the MCP write path (mcp/resolve.ts) — a model
// may know a project's name ("Klinik Sehat Website") but not its key or id.
// Archived projects are excluded — resolving "the redesign" shouldn't hand
// back a project retired six months ago.
export async function findProjectsByExactName(name: string) {
  return db
    .select()
    .from(project)
    .where(and(isNull(project.archivedAt), ilike(project.name, name)))
}

export async function findProjectsByNameContains(name: string) {
  return db
    .select()
    .from(project)
    .where(and(isNull(project.archivedAt), ilike(project.name, `%${escapeLikeTerm(name)}%`)))
}

export async function createProject(input: typeof project.$inferInsert) {
  // A single-row insert() always returns exactly one row (or throws).
  const [row] = await db.insert(project).values(input).returning()
  if (!row) throw new Error('insert returned no row')
  return row
}

export async function updateProject(id: string, input: Partial<typeof project.$inferInsert>) {
  const [row] = await db
    .update(project)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(project.id, id))
    .returning()
  return row ?? null
}

export async function archiveProject(id: string): Promise<void> {
  await db.update(project).set({ archivedAt: new Date() }).where(eq(project.id, id))
}
