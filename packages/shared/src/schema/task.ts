import { z } from 'zod'

// ─── Task contract ──────────────────────────────────────────────────────
// See docs/plans/task-module.md for the full design rationale. Project >
// Task > Sub-task (one level), a five-state status with free transitions
// (reopening is normal, so there is no transition matrix), and manual
// ordering via a fractional sortKey (see ../order-key.ts).

export const taskStatus = z.enum(['backlog', 'todo', 'in_progress', 'done', 'canceled'])
export type TaskStatus = z.infer<typeof taskStatus>

// Display/group order for the list and the board — the one place this order
// is decided; the API's ORDER BY and the web's grouping both read from it.
export const STATUS_ORDER: readonly TaskStatus[] = [
  'backlog',
  'todo',
  'in_progress',
  'done',
  'canceled',
]

export const taskPriority = z.enum(['none', 'low', 'medium', 'high', 'urgent'])
export type TaskPriority = z.infer<typeof taskPriority>

// Lower rank sorts first (most urgent first). Not alphabetical — 'none' is
// deliberately last, not first, so untriaged tasks don't look prioritized.
export const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
  none: 4,
}

// T-shirt size estimate. Unlike priority there is no "unset" member of the
// enum — an un-sized task is simply `size: null`, not a sixth option — so
// the declaration order (smallest to largest) already is the display order,
// with no PRIORITY_RANK-style lookup needed.
export const taskSize = z.enum(['xs', 's', 'm', 'l', 'xl', '2xl'])
export type TaskSize = z.infer<typeof taskSize>

export const taskSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid().nullable(),
  // One level only — a task whose parentTaskId is set cannot itself be a
  // parent. Enforced in task.service.ts's assertSubtaskDepth(), not here.
  parentTaskId: z.string().uuid().nullable(),
  // Human-readable identifier scope — HOME-12. Null for tasks with no
  // project (the inbox never allocates numbers).
  number: z.number().int().nullable(),
  title: z.string(),
  description: z.string().nullable(),
  status: taskStatus,
  priority: taskPriority,
  size: taskSize.nullable(),
  // Fractional index for manual (drag-and-drop) ordering — see order-key.ts.
  sortKey: z.string(),
  ownerId: z.string().uuid(),
  assigneeId: z.string().uuid().nullable(),
  // Tier A PII — see AGENTS.md > PII access. Never queried inline outside
  // task.repo.ts.
  contactName: z.string().nullable(),
  contactEmail: z.string().email().nullable(),
  contactPhone: z.string().nullable(),
  dueAt: z.string().datetime().nullable(),
  // Manual "work on this today" pick — independent of dueAt. See
  // apps/web/src/lib/task-due.ts and components/task/task-list.tsx's
  // TodaySection.
  pickedForToday: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})
export type Task = z.infer<typeof taskSchema>

export const createTaskInput = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(5000).optional(),
  projectId: z.string().uuid().optional(),
  parentTaskId: z.string().uuid().optional(),
  // No .default() here on purpose — z.infer of a defaulted field collapses
  // to non-optional in the *output* type, which then mismatches the client's
  // *input* type (defaults apply server-side). The default lives in
  // task.service.ts (and the DB column) instead.
  priority: taskPriority.optional(),
  size: taskSize.optional(),
  assigneeId: z.string().uuid().optional(),
  contactName: z.string().max(120).optional(),
  contactEmail: z.string().email().optional(),
  contactPhone: z.string().max(40).optional(),
  dueAt: z.string().datetime().optional(),
})
export type CreateTaskInput = z.infer<typeof createTaskInput>

export const updateTaskInput = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(5000).nullable().optional(),
  projectId: z.string().uuid().nullable().optional(),
  parentTaskId: z.string().uuid().nullable().optional(),
  priority: taskPriority.optional(),
  size: taskSize.nullable().optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  contactName: z.string().max(120).nullable().optional(),
  contactEmail: z.string().email().nullable().optional(),
  contactPhone: z.string().max(40).nullable().optional(),
  dueAt: z.string().datetime().nullable().optional(),
  pickedForToday: z.boolean().optional(),
})
export type UpdateTaskInput = z.infer<typeof updateTaskInput>

export const changeTaskStatusInput = z.object({ status: taskStatus })
export type ChangeTaskStatusInput = z.infer<typeof changeTaskStatusInput>

// Drag-and-drop move: the client sends the new neighbours, the server
// computes the sortKey between them — see docs/plans/task-module.md §2.6 for
// why the client never computes the key itself. `status` is present only
// when the card crossed into a different column.
export const moveTaskInput = z.object({
  status: taskStatus.optional(),
  prevTaskId: z.string().uuid().nullable().optional(),
  nextTaskId: z.string().uuid().nullable().optional(),
})
export type MoveTaskInput = z.infer<typeof moveTaskInput>

export const listTaskQuery = z.object({
  status: taskStatus.optional(),
  priority: taskPriority.optional(),
  size: taskSize.optional(),
  assigneeId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  parentTaskId: z.string().uuid().optional(),
  // Free-text search over title only (not description) — added for the MCP
  // search tool, where a model has a phrase, not an id. Case-insensitive
  // substring match.
  q: z.string().max(120).optional(),
  // Default excludes sub-tasks from list results — see §2.3. Set true to
  // fetch a task's children (used by the detail page's sub-task section).
  includeSubtasks: z.coerce.boolean().optional(),
})
export type ListTaskQuery = z.infer<typeof listTaskQuery>

export const taskAttachmentSchema = z.object({
  id: z.string().uuid(),
  taskId: z.string().uuid(),
  fileName: z.string(),
  fileUrl: z.string(),
  uploadedBy: z.string().uuid(),
  createdAt: z.string().datetime(),
})
export type TaskAttachment = z.infer<typeof taskAttachmentSchema>
