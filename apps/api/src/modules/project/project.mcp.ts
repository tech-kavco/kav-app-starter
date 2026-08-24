import type { CreateProjectInput, UpdateProjectInput } from '@app/shared'
import { projectStatus } from '@app/shared'
import { z } from 'zod'
import { toIso } from '../../mcp/date'
import type { ToolRegistry } from '../../mcp/tool-registry'
import { toolResult } from '../../mcp/tool-result'
import * as service from './project.service'

const createInput = z.object({
  key: z
    .string()
    .regex(/^[A-Za-z][A-Za-z0-9]{1,5}$/, '2-6 letters/digits, starting with a letter')
    .describe('Short prefix for task ids, e.g. "HOME" → HOME-12. Immutable once set.'),
  name: z.string().min(1).max(120),
  description: z.string().max(5000).optional(),
  status: projectStatus.optional().describe('Defaults to "planned"'),
  targetDate: z.string().optional().describe('ISO date or datetime'),
  dryRun: z
    .boolean()
    .optional()
    .describe('If true, resolve and validate but do not save — use to preview before committing.'),
})

const updateInput = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(5000).nullable().optional(),
  status: projectStatus.optional(),
  targetDate: z.string().nullable().optional().describe('ISO date/datetime, or null to clear it'),
  archived: z
    .boolean()
    .optional()
    .describe(
      'Set true to archive the project. There is no unarchive tool — use the web app for that.',
    ),
})

export function registerProjectTools(registry: ToolRegistry, actor: { id: string }): void {
  registry.register(
    'project_create',
    {
      title: 'Create a project',
      description:
        'Creates a project. key becomes the prefix for every task created under it (e.g. "HOME" → HOME-12) and can\'t be changed later.',
    },
    createInput,
    async (args) => {
      const input: CreateProjectInput = {
        key: args.key.toUpperCase(),
        name: args.name,
        description: args.description,
        status: args.status,
        targetDate: args.targetDate ? toIso(args.targetDate) : undefined,
      }
      if (args.dryRun) return toolResult({ dryRun: true, resolved: input })
      const row = await service.createProject(actor, input)
      return toolResult({ created: true, project: row })
    },
  )

  registry.register(
    'project_update',
    {
      title: 'Update a project',
      description:
        'Edits an existing project — name, description, status, or target date. Set archived: true to archive it (projects are archived, never deleted — their tasks keep pointing at them). key is immutable and not editable here.',
    },
    updateInput,
    async (args) => {
      const { id, archived, targetDate, ...rest } = args
      const patch: UpdateProjectInput = {}
      if (rest.name !== undefined) patch.name = rest.name
      if (rest.description !== undefined) patch.description = rest.description
      if (rest.status !== undefined) patch.status = rest.status
      if (targetDate !== undefined)
        patch.targetDate = targetDate === null ? null : toIso(targetDate)

      let row =
        Object.keys(patch).length > 0
          ? await service.updateProject(actor, id, patch)
          : await service.getProject(actor, id)
      if (archived) {
        await service.archiveProject(actor, id)
        row = await service.getProject(actor, id)
      }
      return toolResult({ updated: true, project: row })
    },
  )
}
