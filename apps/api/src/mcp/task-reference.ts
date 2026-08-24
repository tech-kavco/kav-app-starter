import { taskPriority, taskSize, taskStatus } from '@app/shared'
import { z } from 'zod'
import * as projectService from '../modules/project/project.service'
import * as taskService from '../modules/task/task.service'
import type { ToolRegistry } from './tool-registry'
import { toolResult } from './tool-result'

const referenceInput = z.object({})

// Cross-module — project/member reference data in one call, so a model
// resolves names to ids once per session instead of round-tripping per
// field.
export function registerTaskReferenceTools(registry: ToolRegistry, actor: { id: string }): void {
  registry.register(
    'task_reference',
    {
      title: 'Task management reference data',
      description:
        'Projects (with key, status, and live progress), assignable users, and the status/priority/size vocabulary. Call this first — every other task/project tool accepts an id from here (or, as a fallback, a name/key/email). Dates are ISO 8601 (YYYY-MM-DD or full timestamp).',
    },
    referenceInput,
    async () => {
      const [projects, members] = await Promise.all([
        projectService.listProjects(actor, {}),
        taskService.listMembers(actor),
      ])
      return toolResult({
        projects: projects.map((p) => ({
          id: p.id,
          key: p.key,
          name: p.name,
          status: p.status,
          targetDate: p.targetDate,
          openTaskCount: p.openTaskCount,
          doneTaskCount: p.doneTaskCount,
          progress: p.progress,
        })),
        members: members.map((m) => ({ id: m.id, name: m.name, email: m.email })),
        statuses: taskStatus.options,
        priorities: taskPriority.options,
        sizes: taskSize.options,
      })
    },
  )
}
