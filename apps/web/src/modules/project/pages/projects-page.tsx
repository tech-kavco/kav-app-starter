import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { toast } from 'sonner'
import { ProjectStatusBadge } from '@/components/project/status'
import { Button } from '@/components/ui/button'
import { useCreateProject, useProjects } from '@/modules/project/project.queries'

export function ProjectsPage() {
  const { data: projects, isLoading } = useProjects()
  const createProject = useCreateProject()

  const [key, setKey] = useState('')
  const [name, setName] = useState('')

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await createProject.mutateAsync({
        key: key.toUpperCase(),
        name,
      })
      setKey('')
      setName('')
      toast.success('Project created')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create project')
    }
  }

  return (
    <div>
      <h1 className="font-display text-2xl italic text-ink">Projects</h1>

      <form onSubmit={onCreate} className="mt-4 flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="proj-key" className="block text-xs font-medium text-gray-700">
            Key
          </label>
          <input
            id="proj-key"
            required
            placeholder="HOME"
            value={key}
            onChange={(e) => setKey(e.target.value.toUpperCase())}
            maxLength={6}
            className="mt-1 w-24 rounded-md border border-gray-300 px-2 py-1 text-sm uppercase"
          />
        </div>
        <div>
          <label htmlFor="proj-name" className="block text-xs font-medium text-gray-700">
            Name
          </label>
          <input
            id="proj-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 rounded-md border border-gray-300 px-2 py-1 text-sm"
          />
        </div>
        <Button type="submit" variant="primary" disabled={createProject.isPending}>
          Add project
        </Button>
      </form>

      <div className="mt-4 overflow-x-auto rounded-md border border-gray-200 bg-white">
        {isLoading && <p className="p-4 text-sm text-gray-500">Loading…</p>}
        {projects?.length === 0 && <p className="p-4 text-sm text-gray-500">No projects yet.</p>}
        {projects && projects.length > 0 && (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-gray-200 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-2">Project</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Progress</th>
                <th className="px-4 py-2 text-right">Open</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {projects.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50">
                  <td className="px-4 py-2">
                    <Link
                      to="/app/work/projects/$id"
                      params={{ id: p.id }}
                      className="flex items-center gap-2 font-medium text-gray-900 hover:underline"
                    >
                      <span className="rounded border border-gray-200 bg-gray-50 px-1.5 py-0.5 font-mono text-xs text-gray-600">
                        {p.key}
                      </span>
                      {p.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    <ProjectStatusBadge status={p.status} />
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-gray-100">
                        <div
                          className="h-full bg-emerald-500"
                          style={{ width: `${Math.round((p.progress ?? 0) * 100)}%` }}
                        />
                      </div>
                      <span className="tabular-nums text-xs text-gray-500">
                        {p.progress === null ? '—' : `${Math.round(p.progress * 100)}%`}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums text-gray-900">
                    {p.openTaskCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
