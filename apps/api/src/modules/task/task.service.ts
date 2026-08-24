import { ApiErrors } from '@app/core-http'
import type { Storage } from '@app/core-storage'
import type {
  ChangeTaskStatusInput,
  CreateTaskInput,
  ListTaskQuery,
  MoveTaskInput,
  UpdateTaskInput,
} from '@app/shared'
import { generateKeyBetween, newUuid } from '@app/shared'
import { can, canList, effectiveRole } from '../../authz'
import { recordAudit } from '../../lib/audit'
import * as repo from './task.repo'

// Pure — exported for unit testing. One level of sub-tasking only (see
// docs/plans/task-module.md §2.3), checked from both directions: the
// proposed parent must not itself be a sub-task, and the task being
// converted must not already have children of its own (otherwise it would
// gain both a parent and children at once — the depth this rule exists to
// forbid).
export function assertSubtaskDepth(
  parent: { parentTaskId: string | null },
  taskHasChildren: boolean,
): void {
  if (parent.parentTaskId) {
    throw ApiErrors.conflict('A sub-task cannot itself have sub-tasks (max one level of nesting).')
  }
  if (taskHasChildren) {
    throw ApiErrors.conflict('A task with its own sub-tasks cannot become a sub-task itself.')
  }
}

export async function listTasks(actor: { id: string }, filter: ListTaskQuery) {
  const { allowed } = await canList(actor, 'task.read')
  if (!allowed) throw ApiErrors.forbidden()
  return repo.listTasks(filter)
}

// Users eligible for assignment — gated on task.read since
// that's the context this is used in (the MCP reference tool and, if a web
// assignee picker is ever added, that too). No dedicated "user" module in
// this app, so this lives here rather than behind one that doesn't exist.
export async function listMembers(actor: { id: string }) {
  const { allowed } = await canList(actor, 'task.read')
  if (!allowed) throw ApiErrors.forbidden()
  return repo.listMembers()
}

export async function getTask(actor: { id: string }, id: string) {
  const { allowed } = await can(actor, 'task.read')
  if (!allowed) throw ApiErrors.forbidden()
  const row = await repo.findTaskById(id)
  if (!row) throw ApiErrors.notFound('Task')
  return row
}

export async function createTask(actor: { id: string }, input: CreateTaskInput) {
  const { allowed, roles } = await can(actor, 'task.create')
  if (!allowed) throw ApiErrors.forbidden()

  let projectId = input.projectId ?? null
  if (input.parentTaskId) {
    const parent = await repo.findTaskById(input.parentTaskId)
    if (!parent) throw ApiErrors.notFound('Parent task')
    assertSubtaskDepth(parent, false) // a brand-new task can't have children yet
    projectId = parent.projectId // inherits the parent's project — see §2.3
  }

  // New tasks land at the end of the Todo column (the DB default status).
  const lastKey = await repo.findMaxSortKeyForStatus('todo')
  const sortKey = generateKeyBetween(lastKey, null)

  const row = await repo.createTaskWithNumber({
    title: input.title,
    description: input.description ?? null,
    projectId,
    parentTaskId: input.parentTaskId ?? null,
    priority: input.priority ?? 'medium',
    size: input.size ?? 'm',
    sortKey,
    ownerId: actor.id,
    assigneeId: input.assigneeId ?? null,
    contactName: input.contactName ?? null,
    contactEmail: input.contactEmail ?? null,
    contactPhone: input.contactPhone ?? null,
    dueAt: input.dueAt ? new Date(input.dueAt) : null,
  })

  await recordAudit({
    action: 'task.create',
    entityType: 'task',
    entityId: row.id,
    actorRole: effectiveRole(roles),
    // contactEmail/contactPhone are auto-masked by core-audit's denylist;
    // contactName has no purpose-built masker (would be forced through
    // phone-digit extraction and nulled) so it's left out entirely rather
    // than risk masking it wrong.
    metadata: { title: row.title, contactEmail: row.contactEmail, contactPhone: row.contactPhone },
  })

  const finalRow = await repo.findTaskById(row.id)
  if (!finalRow) throw ApiErrors.notFound('Task')
  return finalRow
}

export async function updateTask(actor: { id: string }, id: string, input: UpdateTaskInput) {
  const { allowed, roles } = await can(actor, 'task.update')
  if (!allowed) throw ApiErrors.forbidden()

  const existing = await repo.findTaskById(id)
  if (!existing) throw ApiErrors.notFound('Task')

  let nextProjectId = existing.projectId

  if (input.parentTaskId !== undefined && input.parentTaskId !== existing.parentTaskId) {
    if (input.parentTaskId === null) {
      // Promoting to top-level — removing a parent can never create a depth
      // violation, and the task keeps whatever project it already has.
    } else {
      const parent = await repo.findTaskById(input.parentTaskId)
      if (!parent) throw ApiErrors.notFound('Parent task')
      const childExists = await repo.hasChildren(id)
      assertSubtaskDepth(parent, childExists)
      nextProjectId = parent.projectId // inherit — overrides any projectId also passed
    }
  } else if (
    existing.parentTaskId &&
    input.projectId !== undefined &&
    input.projectId !== existing.projectId
  ) {
    throw ApiErrors.conflict(
      "Sub-tasks inherit their parent's project — move the parent task instead.",
    )
  } else if (input.projectId !== undefined) {
    nextProjectId = input.projectId
  }

  const row = await repo.updateTask(id, {
    title: input.title,
    description: input.description,
    priority: input.priority,
    size: input.size,
    assigneeId: input.assigneeId,
    contactName: input.contactName,
    contactEmail: input.contactEmail,
    contactPhone: input.contactPhone,
    dueAt:
      input.dueAt === undefined ? undefined : input.dueAt === null ? null : new Date(input.dueAt),
    parentTaskId: input.parentTaskId,
    pickedForToday: input.pickedForToday,
  })
  if (!row) throw ApiErrors.notFound('Task')

  if (nextProjectId !== existing.projectId) {
    await repo.reparentTask(id, nextProjectId)
  }

  await recordAudit({
    action: 'task.update',
    entityType: 'task',
    entityId: id,
    actorRole: effectiveRole(roles),
    metadata: {
      title: input.title,
      priority: input.priority,
      contactEmail: input.contactEmail,
      contactPhone: input.contactPhone,
      dueAt: input.dueAt,
      pickedForToday: input.pickedForToday,
    },
  })

  const finalRow = await repo.findTaskById(id)
  if (!finalRow) throw ApiErrors.notFound('Task')
  return finalRow
}

export async function changeTaskStatus(
  actor: { id: string },
  id: string,
  input: ChangeTaskStatusInput,
) {
  const { allowed, roles } = await can(actor, 'task.status_change')
  if (!allowed) throw ApiErrors.forbidden()

  const existing = await repo.findTaskById(id)
  if (!existing) throw ApiErrors.notFound('Task')

  const row = await repo.updateTask(id, { status: input.status })
  if (!row) throw ApiErrors.notFound('Task')
  await recordAudit({
    action: 'task.status_change',
    entityType: 'task',
    entityId: row.id,
    fromStatus: existing.status,
    toStatus: row.status,
    actorRole: effectiveRole(roles),
  })

  const finalRow = await repo.findTaskById(id)
  if (!finalRow) throw ApiErrors.notFound('Task')
  return finalRow
}

// Drag-and-drop move: the client sends the new neighbours, this computes
// the sortKey between them — see docs/plans/task-module.md §2.6 for why the
// server (not the client) computes the key. A pure reorder within a column
// (no status change) emits no audit event: it's a view preference, not a
// domain action, and auditing it would bury real history under drag noise.
export async function moveTask(actor: { id: string }, id: string, input: MoveTaskInput) {
  const { allowed, roles } = await can(actor, 'task.update')
  if (!allowed) throw ApiErrors.forbidden()

  const existing = await repo.findTaskById(id)
  if (!existing) throw ApiErrors.notFound('Task')

  const keys = await repo.findSortKeys([input.prevTaskId, input.nextTaskId])
  const prevKey = input.prevTaskId ? (keys.get(input.prevTaskId) ?? null) : null
  const nextKey = input.nextTaskId ? (keys.get(input.nextTaskId) ?? null) : null
  const sortKey = generateKeyBetween(prevKey, nextKey)
  const nextStatus = input.status ?? existing.status

  await repo.updateTask(id, { sortKey, status: nextStatus })

  if (nextStatus !== existing.status) {
    await recordAudit({
      action: 'task.status_change',
      entityType: 'task',
      entityId: id,
      fromStatus: existing.status,
      toStatus: nextStatus,
      actorRole: effectiveRole(roles),
    })
  }

  const row = await repo.findTaskById(id)
  if (!row) throw ApiErrors.notFound('Task')
  return row
}

export async function deleteTask(actor: { id: string }, id: string) {
  const existing = await repo.findTaskById(id)
  if (!existing) throw ApiErrors.notFound('Task')
  // Delete stays owner-only even though read/update are now shared — see
  // docs/plans/task-module.md §2.9: anyone can edit or close anyone else's
  // task, but only its creator can destroy it.
  const { allowed, roles } = await can(actor, 'task.delete', { ownerId: existing.ownerId })
  if (!allowed) throw ApiErrors.forbidden()

  await repo.softDeleteTask(id)
  await recordAudit({
    action: 'task.delete',
    entityType: 'task',
    entityId: id,
    actorRole: effectiveRole(roles),
  })
}

export async function listAttachments(actor: { id: string }, taskId: string) {
  const { allowed } = await can(actor, 'task.read')
  if (!allowed) throw ApiErrors.forbidden()
  const existing = await repo.findTaskById(taskId)
  if (!existing) throw ApiErrors.notFound('Task')
  return repo.listAttachmentsByTask(taskId)
}

export async function uploadAttachment(
  storage: Storage,
  actor: { id: string },
  taskId: string,
  file: { name: string; buffer: Buffer },
) {
  const { allowed, roles } = await can(actor, 'task.attachment.create')
  if (!allowed) throw ApiErrors.forbidden()
  const taskRow = await repo.findTaskById(taskId)
  if (!taskRow) throw ApiErrors.notFound('Task')

  const safeName = file.name.replace(/[/\\]/g, '_')
  const key = `task/${taskId}/${newUuid()}-${safeName}`
  const { url } = await storage.upload(file.buffer, key)
  const row = await repo.createAttachment({
    taskId,
    fileName: file.name,
    fileUrl: url,
    uploadedBy: actor.id,
  })
  await recordAudit({
    action: 'task.attachment.create',
    entityType: 'task',
    entityId: taskId,
    actorRole: effectiveRole(roles),
    metadata: { fileName: file.name },
  })
  return row
}
