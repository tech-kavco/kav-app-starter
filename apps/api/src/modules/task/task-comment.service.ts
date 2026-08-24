import { ApiErrors } from '@app/core-http'
import type { CreateTaskCommentInput, UpdateTaskCommentInput } from '@app/shared'
import { can, effectiveRole } from '../../authz'
import { recordAudit } from '../../lib/audit'
import * as taskService from './task.service'
import * as repo from './task-comment.repo'

export async function listComments(actor: { id: string }, taskId: string) {
  await taskService.getTask(actor, taskId) // 404/403 guard — can't list comments on a task you can't read
  return repo.listCommentsByTask(taskId)
}

export async function createComment(
  actor: { id: string },
  taskId: string,
  input: CreateTaskCommentInput,
) {
  await taskService.getTask(actor, taskId) // 404/403 guard
  const { allowed, roles } = await can(actor, 'task.comment.create')
  if (!allowed) throw ApiErrors.forbidden()

  const row = await repo.createComment({ taskId, authorId: actor.id, body: input.body })
  // entityId is the task's id (not the comment's) so a task's activity feed
  // — GET /audit?entityType=task&entityId=<taskId> — finds this event too.
  // The comment itself renders from task_comment, not from this row; the
  // web feed filters task.comment.* out of the audit stream it displays to
  // avoid showing every comment twice — see docs/plans/task-module.md §2.7.
  await recordAudit({
    action: 'task.comment.create',
    entityType: 'task',
    entityId: taskId,
    actorRole: effectiveRole(roles),
  })
  return row
}

export async function updateComment(
  actor: { id: string },
  commentId: string,
  input: UpdateTaskCommentInput,
) {
  const existing = await repo.findCommentById(commentId)
  if (!existing) throw ApiErrors.notFound('Comment')
  const { allowed, roles } = await can(actor, 'task.comment.update', {
    ownerId: existing.authorId,
  })
  if (!allowed) throw ApiErrors.forbidden()

  const row = await repo.updateComment(commentId, input.body)
  if (!row) throw ApiErrors.notFound('Comment')
  await recordAudit({
    action: 'task.comment.update',
    entityType: 'task',
    entityId: existing.taskId,
    actorRole: effectiveRole(roles),
  })
  return row
}

export async function deleteComment(actor: { id: string }, commentId: string) {
  const existing = await repo.findCommentById(commentId)
  if (!existing) throw ApiErrors.notFound('Comment')
  const { allowed, roles } = await can(actor, 'task.comment.delete', {
    ownerId: existing.authorId,
  })
  if (!allowed) throw ApiErrors.forbidden()

  await repo.softDeleteComment(commentId)
  await recordAudit({
    action: 'task.comment.delete',
    entityType: 'task',
    entityId: existing.taskId,
    actorRole: effectiveRole(roles),
  })
}
