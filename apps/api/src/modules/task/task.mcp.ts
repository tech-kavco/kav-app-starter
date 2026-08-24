import type { CreateTaskInput, UpdateTaskInput } from '@app/shared'
import { taskPriority, taskSize, taskStatus } from '@app/shared'
import { z } from 'zod'
import { toIso } from '../../mcp/date'
import { resolveAssigneeId, resolveProjectId } from '../../mcp/resolve'
import type { ToolRegistry } from '../../mcp/tool-registry'
import { toolResult } from '../../mcp/tool-result'
import * as service from './task.service'
import * as commentService from './task-comment.service'

const searchInput = z.object({
  status: taskStatus.optional(),
  priority: taskPriority.optional(),
  size: taskSize.optional().describe('T-shirt size estimate'),
  projectId: z.string().uuid().optional(),
  project: z
    .string()
    .optional()
    .describe('Project name or key fallback, used when projectId is omitted'),
  assigneeId: z.string().uuid().optional(),
  assigneeEmail: z.string().email().optional().describe('Assignee email fallback'),
  parentTaskId: z.string().uuid().optional().describe("List only this task's sub-tasks"),
  q: z.string().max(120).optional().describe('Free-text search over the task title'),
  includeSubtasks: z
    .boolean()
    .optional()
    .describe('Include sub-tasks in results — default is top-level tasks only'),
})

const getInput = z.object({ id: z.string().uuid() })

const createInput = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(5000).optional(),
  projectId: z.string().uuid().optional(),
  project: z
    .string()
    .optional()
    .describe(
      'Project name or key fallback, used when projectId is omitted. Omit both for the inbox (no project).',
    ),
  parentTaskId: z
    .string()
    .uuid()
    .optional()
    .describe(
      "Set to make this a sub-task — it inherits the parent's project. Max one level deep.",
    ),
  priority: taskPriority.optional().describe('Defaults to "medium"'),
  size: taskSize
    .optional()
    .describe('T-shirt size estimate: xs, s, m, l, xl, or 2xl. Defaults to "m".'),
  assigneeId: z.string().uuid().optional(),
  assigneeEmail: z.string().email().optional().describe('Assignee email fallback'),
  contactName: z.string().max(120).optional(),
  contactEmail: z.string().email().optional(),
  contactPhone: z.string().max(40).optional(),
  dueAt: z.string().optional().describe('ISO date or datetime, e.g. "2026-08-20"'),
  dryRun: z
    .boolean()
    .optional()
    .describe('If true, resolve and validate but do not save — use to preview before committing.'),
})

const updateInput = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(5000).nullable().optional(),
  status: taskStatus
    .optional()
    .describe('Any status is reachable from any other — reopening a done task is normal.'),
  priority: taskPriority.optional(),
  size: taskSize.nullable().optional().describe('T-shirt size estimate, or null to unset it'),
  projectId: z.string().uuid().nullable().optional(),
  project: z.string().optional().describe('Project name/key fallback — set only to move the task'),
  parentTaskId: z
    .string()
    .uuid()
    .nullable()
    .optional()
    .describe('Set to make this a sub-task, or null to promote it back to top-level'),
  assigneeId: z.string().uuid().nullable().optional(),
  assigneeEmail: z.string().email().optional().describe('Assignee email fallback'),
  contactName: z.string().max(120).nullable().optional(),
  contactEmail: z.string().email().nullable().optional(),
  contactPhone: z.string().max(40).nullable().optional(),
  dueAt: z.string().nullable().optional().describe('ISO date/datetime, or null to clear it'),
  pickedForToday: z
    .boolean()
    .optional()
    .describe('Manual "work on this today" pick, independent of dueAt'),
})

const deleteInput = z.object({ id: z.string().uuid() })

const commentInput = z.object({
  taskId: z.string().uuid(),
  body: z.string().min(1).max(5000),
})

export function registerTaskTools(registry: ToolRegistry, actor: { id: string }): void {
  registry.register(
    'task_search',
    {
      title: 'Search tasks',
      description:
        "Filterable list of tasks — by status, priority, size, project, assignee, or a free-text title search. Sub-tasks are excluded by default (set includeSubtasks, or pass parentTaskId to list one task's children). Call task_reference first for project/member ids.",
    },
    searchInput,
    async (args) => {
      const projectId = await resolveProjectId(args)
      const assigneeId = await resolveAssigneeId(args)
      const items = await service.listTasks(actor, {
        status: args.status,
        priority: args.priority,
        size: args.size,
        projectId,
        assigneeId,
        parentTaskId: args.parentTaskId,
        q: args.q,
        includeSubtasks: args.includeSubtasks,
      })
      return toolResult({ items, count: items.length })
    },
  )

  registry.register(
    'task_get',
    {
      title: 'Get task detail',
      description:
        'One task in full — including its sub-tasks and comments. Use after task_search to drill into a specific result, or right after task_create to confirm what was recorded.',
    },
    getInput,
    async (args) => {
      const [task, subtasks, comments] = await Promise.all([
        service.getTask(actor, args.id),
        service.listTasks(actor, { parentTaskId: args.id }),
        commentService.listComments(actor, args.id),
      ])
      return toolResult({ task, subtasks, comments })
    },
  )

  registry.register(
    'task_create',
    {
      title: 'Create a task',
      description:
        'Creates a task (or a sub-task, via parentTaskId). Prefer projectId/assigneeId from task_reference; project/assigneeEmail are resolved server-side as a fallback and error with candidates if ambiguous or not found. A project-scoped task gets a human-readable id like "HOME-12" automatically.',
    },
    createInput,
    async (args) => {
      const projectId = args.parentTaskId ? undefined : await resolveProjectId(args)
      const assigneeId = await resolveAssigneeId(args)
      const input: CreateTaskInput = {
        title: args.title,
        description: args.description,
        projectId,
        parentTaskId: args.parentTaskId,
        priority: args.priority,
        size: args.size,
        assigneeId,
        contactName: args.contactName,
        contactEmail: args.contactEmail,
        contactPhone: args.contactPhone,
        dueAt: args.dueAt ? toIso(args.dueAt) : undefined,
      }
      if (args.dryRun) return toolResult({ dryRun: true, resolved: input })
      const row = await service.createTask(actor, input)
      return toolResult({ created: true, task: row })
    },
  )

  registry.register(
    'task_update',
    {
      title: 'Update a task',
      description:
        'Edits an existing task — any field, including status (reopening is fine) and moving it to a different project. Omit a field to leave it unchanged; pass null on a nullable field (description, projectId, parentTaskId, assigneeId, contact fields, dueAt) to clear it.',
    },
    updateInput,
    async (args) => {
      const { id, status, project, assigneeEmail, dueAt, ...rest } = args
      const patch: UpdateTaskInput = {}
      if (rest.title !== undefined) patch.title = rest.title
      if (rest.description !== undefined) patch.description = rest.description
      if (rest.priority !== undefined) patch.priority = rest.priority
      if (rest.size !== undefined) patch.size = rest.size
      if (project !== undefined) patch.projectId = await resolveProjectId({ project })
      else if (rest.projectId !== undefined) patch.projectId = rest.projectId
      if (rest.parentTaskId !== undefined) patch.parentTaskId = rest.parentTaskId
      if (assigneeEmail !== undefined) patch.assigneeId = await resolveAssigneeId({ assigneeEmail })
      else if (rest.assigneeId !== undefined) patch.assigneeId = rest.assigneeId
      if (rest.contactName !== undefined) patch.contactName = rest.contactName
      if (rest.contactEmail !== undefined) patch.contactEmail = rest.contactEmail
      if (rest.contactPhone !== undefined) patch.contactPhone = rest.contactPhone
      if (dueAt !== undefined) patch.dueAt = dueAt === null ? null : toIso(dueAt)
      if (rest.pickedForToday !== undefined) patch.pickedForToday = rest.pickedForToday

      // Only call each underlying action when there's actually something for
      // it to do — an empty updateTask() patch would still emit a spurious
      // "updated this task" audit event right next to the real status
      // change, see docs/plans/task-module.md §2.7 on why the activity feed
      // should only ever show real actions.
      let row: Awaited<ReturnType<typeof service.getTask>> | null = null
      if (Object.keys(patch).length > 0) row = await service.updateTask(actor, id, patch)
      if (status) row = await service.changeTaskStatus(actor, id, { status })
      if (!row) row = await service.getTask(actor, id)
      return toolResult({ updated: true, task: row })
    },
  )

  registry.register(
    'task_delete',
    {
      title: 'Delete a task',
      description:
        "Soft-deletes a task — removed from search immediately, recoverable from the database if needed. Only the task's creator can delete it (anyone can edit/close it, but not destroy it). Confirm with the user before deleting.",
    },
    deleteInput,
    async (args) => {
      const existing = await service.getTask(actor, args.id)
      await service.deleteTask(actor, args.id)
      return toolResult({ deleted: true, task: { id: existing.id, title: existing.title } })
    },
  )

  registry.register(
    'task_comment',
    {
      title: 'Add a comment to a task',
      description: 'Leaves a comment on a task — visible to every member.',
    },
    commentInput,
    async (args) => {
      const row = await commentService.createComment(actor, args.taskId, { body: args.body })
      return toolResult({ created: true, comment: row })
    },
  )
}
