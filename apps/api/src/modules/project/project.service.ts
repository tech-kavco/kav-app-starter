import { ApiErrors } from '@app/core-http'
import type { CreateProjectInput, ListProjectQuery, UpdateProjectInput } from '@app/shared'
import { can, canList, effectiveRole } from '../../authz'
import { recordAudit } from '../../lib/audit'
import * as repo from './project.repo'

export async function listProjects(actor: { id: string }, query: ListProjectQuery) {
  const { allowed } = await canList(actor, 'project.read')
  if (!allowed) throw ApiErrors.forbidden()
  return repo.listProjectSummaries(query)
}

export async function getProject(actor: { id: string }, id: string) {
  const { allowed } = await can(actor, 'project.read')
  if (!allowed) throw ApiErrors.forbidden()
  const row = await repo.findProjectById(id)
  if (!row) throw ApiErrors.notFound('Project')
  return row
}

export async function createProject(actor: { id: string }, input: CreateProjectInput) {
  const { allowed, roles } = await can(actor, 'project.create')
  if (!allowed) throw ApiErrors.forbidden()

  const existing = await repo.findProjectByKey(input.key)
  if (existing) throw ApiErrors.conflict(`Project key "${input.key}" is already in use.`)

  const row = await repo.createProject({
    ...input,
    targetDate: input.targetDate ? new Date(input.targetDate) : undefined,
  })
  await recordAudit({
    action: 'project.create',
    entityType: 'project',
    entityId: row.id,
    actorRole: effectiveRole(roles),
    metadata: { key: row.key, name: row.name },
  })
  return row
}

export async function updateProject(actor: { id: string }, id: string, input: UpdateProjectInput) {
  const { allowed, roles } = await can(actor, 'project.update')
  if (!allowed) throw ApiErrors.forbidden()

  const existing = await repo.findProjectById(id)
  if (!existing) throw ApiErrors.notFound('Project')

  const row = await repo.updateProject(id, {
    ...input,
    targetDate:
      input.targetDate === undefined
        ? undefined
        : input.targetDate === null
          ? null
          : new Date(input.targetDate),
  })
  if (!row) throw ApiErrors.notFound('Project')

  // A status change is common and worth its own action code/history entry —
  // same reasoning as task.status_change, distinct from a plain field edit.
  if (input.status !== undefined && input.status !== existing.status) {
    await recordAudit({
      action: 'project.status_change',
      entityType: 'project',
      entityId: row.id,
      fromStatus: existing.status,
      toStatus: row.status,
      actorRole: effectiveRole(roles),
    })
  }
  const { status: _status, ...rest } = input
  if (Object.values(rest).some((v) => v !== undefined)) {
    await recordAudit({
      action: 'project.update',
      entityType: 'project',
      entityId: row.id,
      actorRole: effectiveRole(roles),
      metadata: rest,
    })
  }
  return row
}

export async function archiveProject(actor: { id: string }, id: string) {
  const { allowed, roles } = await can(actor, 'project.archive')
  if (!allowed) throw ApiErrors.forbidden()

  const existing = await repo.findProjectById(id)
  if (!existing) throw ApiErrors.notFound('Project')

  await repo.archiveProject(id)
  await recordAudit({
    action: 'project.archive',
    entityType: 'project',
    entityId: id,
    actorRole: effectiveRole(roles),
  })
}
