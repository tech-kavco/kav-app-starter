import { z } from 'zod'

// ─── Project contract ───────────────────────────────────────────────────
// See docs/plans/task-module.md §2. Project sits above its tasks. `key` is
// the short prefix used in a task's human-readable identifier (HOME-12) —
// see task.ts's `number` field.

export const projectStatus = z.enum(['planned', 'active', 'paused', 'completed', 'canceled'])
export type ProjectStatus = z.infer<typeof projectStatus>

const projectKey = z
  .string()
  .regex(/^[A-Z][A-Z0-9]{1,5}$/, 'key must be 2-6 uppercase letters/digits, starting with a letter')

export const projectSchema = z.object({
  id: z.string().uuid(),
  key: projectKey,
  name: z.string(),
  description: z.string().nullable(),
  status: projectStatus,
  leadId: z.string().uuid().nullable(),
  color: z.string(),
  targetDate: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  archivedAt: z.string().datetime().nullable(),
})
export type Project = z.infer<typeof projectSchema>

// Adds the counts the list/board pages actually render — computed in
// project.repo.ts via a join, never stored.
export const projectSummarySchema = projectSchema.extend({
  openTaskCount: z.number().int(),
  doneTaskCount: z.number().int(),
  // done / (total - canceled); null when there are no non-canceled tasks yet.
  progress: z.number().min(0).max(1).nullable(),
})
export type ProjectSummary = z.infer<typeof projectSummarySchema>

export const createProjectInput = z.object({
  key: projectKey,
  name: z.string().min(1).max(120),
  description: z.string().max(5000).optional(),
  status: projectStatus.optional(),
  leadId: z.string().uuid().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'color must be a 6-digit hex value, e.g. #6b7280')
    .optional(),
  targetDate: z.string().datetime().optional(),
})
export type CreateProjectInput = z.infer<typeof createProjectInput>

export const updateProjectInput = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(5000).nullable().optional(),
  status: projectStatus.optional(),
  leadId: z.string().uuid().nullable().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'color must be a 6-digit hex value, e.g. #6b7280')
    .optional(),
  targetDate: z.string().datetime().nullable().optional(),
})
export type UpdateProjectInput = z.infer<typeof updateProjectInput>

export const listProjectQuery = z.object({
  status: projectStatus.optional(),
  includeArchived: z.coerce.boolean().optional(),
})
export type ListProjectQuery = z.infer<typeof listProjectQuery>
