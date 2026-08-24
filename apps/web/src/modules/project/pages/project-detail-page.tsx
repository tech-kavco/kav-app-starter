import type { ProjectStatus } from '@app/shared'
import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ProjectStatusSelect } from '@/components/project/status'
import { TaskListGrouped } from '@/components/task/task-list'
import { Card } from '@/components/ui/card'
import { useDebouncedSave } from '@/lib/use-debounced-save'
import { useProject, useProjects, useUpdateProject } from '@/modules/project/project.queries'
import { useTasks } from '@/modules/task/task.queries'
import { projectDetailRoute } from '@/router/routes'

export function ProjectDetailPage() {
  const { id } = projectDetailRoute.useParams()
  const { data: project, isLoading } = useProject(id)
  const { data: projects } = useProjects()
  const { data: tasks } = useTasks({ projectId: id, includeSubtasks: true })
  const updateProject = useUpdateProject(id)

  const [name, setName] = useState('')
  useEffect(() => {
    if (project) setName(project.name)
  }, [project])
  const saveName = useDebouncedSave((value) => {
    if (!project || value === project.name || value.trim() === '') return
    updateProject.mutate({ name: value })
  })

  const [description, setDescription] = useState('')
  useEffect(() => {
    if (project) setDescription(project.description ?? '')
  }, [project])
  const saveDescription = useDebouncedSave((value) => {
    if (!project || value === (project.description ?? '')) return
    updateProject.mutate({ description: value || null })
  })

  const projectKeyById = new Map((projects ?? []).map((p) => [p.id, p.key]))

  if (isLoading) return <p className="text-sm text-gray-500">Loading…</p>
  if (!project) return <p className="text-sm text-gray-500">Project not found.</p>

  const onStatusChange = (status: ProjectStatus) => {
    updateProject.mutate(
      { status },
      {
        onError: (err) =>
          toast.error(err instanceof Error ? err.message : 'Failed to change status'),
      },
    )
  }

  const onTargetDateChange = (value: string) => {
    updateProject.mutate(
      { targetDate: value ? new Date(value).toISOString() : null },
      {
        onError: (err) =>
          toast.error(err instanceof Error ? err.message : 'Failed to change target date'),
      },
    )
  }

  return (
    <div>
      <div className="text-xs text-gray-500">
        <Link to="/app/work/projects" className="hover:underline">
          Projects
        </Link>{' '}
        › {project.key}
      </div>

      <Card className="mt-2 flex flex-wrap items-start gap-4 p-4">
        <span className="rounded-md bg-gray-900 px-2.5 py-1.5 font-mono text-sm font-semibold text-white">
          {project.key}
        </span>
        <div className="min-w-[240px] flex-1">
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              saveName(e.target.value)
            }}
            className="-ml-1 w-full rounded-md border border-transparent px-1 py-0.5 text-lg font-semibold text-gray-900 hover:border-gray-200 focus:border-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-harbor focus-visible:ring-offset-1"
          />
          <textarea
            value={description}
            onChange={(e) => {
              setDescription(e.target.value)
              saveDescription(e.target.value)
            }}
            placeholder="Add a description…"
            rows={2}
            className="-ml-1 mt-1 w-full rounded-md border border-transparent px-1 py-0.5 text-sm text-gray-600 hover:border-gray-200 focus:border-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-harbor focus-visible:ring-offset-1"
          />

          <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-gray-500">
            <span className="flex items-center gap-1.5">
              Status
              <ProjectStatusSelect
                value={project.status}
                onChange={onStatusChange}
                disabled={updateProject.isPending}
              />
            </span>
            <span className="flex items-center gap-1.5">
              Target
              <input
                type="date"
                aria-label="Target date"
                value={project.targetDate ? project.targetDate.slice(0, 10) : ''}
                onChange={(e) => onTargetDateChange(e.target.value)}
                disabled={updateProject.isPending}
                className="rounded-md border border-gray-300 px-2 py-1 text-sm disabled:opacity-50"
              />
            </span>
          </div>
        </div>
      </Card>

      <div className="mt-6">
        {tasks ? (
          <TaskListGrouped tasks={tasks} projectKeyById={projectKeyById} />
        ) : (
          <p className="text-sm text-gray-500">Loading tasks…</p>
        )}
      </div>
    </div>
  )
}
