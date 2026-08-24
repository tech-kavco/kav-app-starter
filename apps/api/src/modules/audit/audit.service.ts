import { ApiErrors } from '@app/core-http'
import type { AuditEntityType } from '@app/shared'
import { can } from '../../authz'
import * as projectService from '../project/project.service'
import * as taskService from '../task/task.service'
import * as repo from './audit.repo'

// Resolving the target entity through its OWNING service (not just this
// module's own `audit.read` grant) is what stops this endpoint from
// becoming a side door around a resource's own read permission — see
// docs/plans/task-module.md §2.7. Each guard throws its usual 404/403 when
// the actor can't read that entity, before any audit rows are returned.
const ENTITY_READ_GUARDS: Partial<
  Record<AuditEntityType, (actor: { id: string }, id: string) => Promise<unknown>>
> = {
  task: (actor, id) => taskService.getTask(actor, id),
  project: (actor, id) => projectService.getProject(actor, id),
}

export async function listAuditEvents(actor: { id: string }, entityType: string, entityId: string) {
  const { allowed } = await can(actor, 'audit.read')
  if (!allowed) throw ApiErrors.forbidden()

  const guard = ENTITY_READ_GUARDS[entityType as AuditEntityType]
  if (!guard) throw ApiErrors.badRequest(`Audit history isn't available for "${entityType}"`)
  await guard(actor, entityId)

  return repo.listAuditEvents(entityType, entityId)
}
