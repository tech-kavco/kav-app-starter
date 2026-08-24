import type { TaskPriority, TaskSize } from '@app/shared'
import { STATUS_ORDER } from '@app/shared'
import { Plus, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { PRIORITY_LABEL, PRIORITY_OPTIONS } from '@/components/task/priority'
import { SIZE_LABEL, SIZE_OPTIONS } from '@/components/task/size'
import { STATUS_LABEL } from '@/components/task/status'
import { TaskListGrouped } from '@/components/task/task-list'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { getProjectColor } from '@/lib/project-color'
import { useDebouncedSave } from '@/lib/use-debounced-save'
import { cn } from '@/lib/utils'
import { useProjects } from '@/modules/project/project.queries'
import { TaskBoard } from '@/modules/task/pages/task-board-page'
import { useCreateTask, useTasks } from '@/modules/task/task.queries'
import { tasksRoute } from '@/router/routes'

const FILTER_SELECT_CLASS = 'rounded-md border border-sand bg-surface px-2 py-1 text-sm text-ink'

// Sentinel for the "no project" bucket in the project filter — tasks don't
// carry a real id for "no project", so hiddenProjectIds needs one to be
// able to toggle that bucket off too.
const NO_PROJECT_KEY = '__none__'

export function TasksPage() {
  const search = tasksRoute.useSearch()
  const navigate = tasksRoute.useNavigate()
  const view = search.view ?? 'list'

  const { data: projects } = useProjects()
  const { data: tasks, isLoading } = useTasks({
    // The board lays every status out as its own column — filtering to one
    // status while viewing the board would just show a single column.
    status: view === 'board' ? undefined : search.status,
    // Project filtering happens client-side below (hiddenProjectIds can
    // hide several projects at once; the API's projectId filter only
    // narrows to one), so it's deliberately not passed through here.
    priority: search.priority,
    size: search.size,
    q: search.q,
    // Only the list view nests sub-tasks under their parent row (via
    // TaskListGrouped's expand/collapse) — the board lays every task out as
    // its own card, so folding sub-tasks in would duplicate them as
    // standalone cards instead of nesting them.
    includeSubtasks: view === 'list',
  })
  const createTask = useCreateTask()

  const [addOpen, setAddOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [projectId, setProjectId] = useState('')
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [size, setSize] = useState<TaskSize | ''>('m')

  const projectKeyById = new Map((projects ?? []).map((p) => [p.id, p.key]))

  const setFilter = (key: 'status' | 'priority' | 'size' | 'q', value: string) => {
    navigate({
      search: (prev) => ({ ...prev, [key]: value || undefined }),
      replace: true,
    })
  }

  const hiddenProjectIds = new Set(search.hiddenProjectIds ?? [])
  const allProjectFilterKeys = [...(projects ?? []).map((p) => p.id), NO_PROJECT_KEY]

  // Hide every project/bucket except this one. Also used to isolate from a
  // task row's project chip.
  const isolateProject = (key: string) => {
    navigate({
      search: (prev) => ({
        ...prev,
        hiddenProjectIds: allProjectFilterKeys.filter((k) => k !== key),
      }),
      replace: true,
    })
  }

  // Toggle a single project (or the "no project" bucket) on/off. From the
  // default "everything shown" state, a plain click isolates instead of
  // hiding — narrowing to one or two projects is the common case, and
  // having to switch every other one off first was the exact friction this
  // replaces. Once something's already filtered, clicks go back to plain
  // add/remove within that set. An empty hidden set collapses back to
  // `undefined` so the default costs nothing in the URL.
  const toggleProject = (key: string) => {
    if (hiddenProjectIds.size === 0) {
      isolateProject(key)
      return
    }
    const next = new Set(hiddenProjectIds)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    navigate({
      search: (prev) => ({
        ...prev,
        hiddenProjectIds: next.size > 0 ? [...next] : undefined,
      }),
      replace: true,
    })
  }

  const visibleTasks = tasks?.filter((t) => !hiddenProjectIds.has(t.projectId ?? NO_PROJECT_KEY))

  // Local input state, separate from the URL — the URL (and thus the
  // /tasks?q= request) updates on a debounce so typing doesn't fire a
  // request (and a browser-history replace) per keystroke.
  const [searchInput, setSearchInput] = useState(search.q ?? '')
  useEffect(() => {
    setSearchInput(search.q ?? '')
  }, [search.q])
  const debouncedSetQuery = useDebouncedSave((value) => setFilter('q', value), 350)

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await createTask.mutateAsync({
        title,
        projectId: projectId || undefined,
        priority: priority || undefined,
        size: size || undefined,
      })
      setTitle('')
      setPriority('medium')
      setSize('m')
      setAddOpen(false)
      toast.success('Task created')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create task')
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl italic text-ink">Tasks</h1>
        <Button variant="primary" onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add task
        </Button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-sand bg-surface p-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint"
            aria-hidden="true"
          />
          <input
            aria-label="Search tasks"
            type="text"
            placeholder="Search titles…"
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value)
              debouncedSetQuery(e.target.value)
            }}
            className="w-48 rounded-md border border-sand bg-surface py-1 pl-7 pr-7 text-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-harbor focus-visible:ring-offset-1"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('')
                setFilter('q', '')
              }}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-faint hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        {view === 'list' && (
          <select
            aria-label="Filter by status"
            value={search.status ?? ''}
            onChange={(e) => setFilter('status', e.target.value)}
            className={FILTER_SELECT_CLASS}
          >
            <option value="">All statuses</option>
            {STATUS_ORDER.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        )}
        <fieldset className="m-0 flex flex-wrap items-center gap-1.5 border-0 p-0">
          <legend className="sr-only">Filter by project</legend>
          {projects?.map((p) => {
            const isOn = !hiddenProjectIds.has(p.id)
            const color = getProjectColor(p.id)
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggleProject(p.id)}
                aria-pressed={isOn}
                title={
                  hiddenProjectIds.size === 0
                    ? `Show only ${p.key} · ${p.name}`
                    : `${p.key} · ${p.name}`
                }
                style={{ backgroundColor: color.bg, color: color.text }}
                className={cn(
                  'inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold transition-[opacity,filter]',
                  isOn ? 'opacity-100' : 'opacity-40 grayscale',
                )}
              >
                {p.key}
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => toggleProject(NO_PROJECT_KEY)}
            aria-pressed={!hiddenProjectIds.has(NO_PROJECT_KEY)}
            title={
              hiddenProjectIds.size === 0
                ? 'Show only tasks with no project'
                : 'Tasks with no project'
            }
            className={cn(
              'inline-flex items-center rounded bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold text-ink-soft transition-opacity',
              hiddenProjectIds.has(NO_PROJECT_KEY) ? 'opacity-40' : 'opacity-100',
            )}
          >
            No project
          </button>
          {hiddenProjectIds.size > 0 && (
            <button
              type="button"
              onClick={() =>
                navigate({
                  search: (prev) => ({ ...prev, hiddenProjectIds: undefined }),
                  replace: true,
                })
              }
              className="text-[11px] font-medium text-ink-faint underline-offset-2 hover:text-ink hover:underline"
            >
              Show all
            </button>
          )}
        </fieldset>
        <select
          aria-label="Filter by priority"
          value={search.priority ?? ''}
          onChange={(e) => setFilter('priority', e.target.value)}
          className={FILTER_SELECT_CLASS}
        >
          <option value="">All priorities</option>
          {PRIORITY_OPTIONS.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by size"
          value={search.size ?? ''}
          onChange={(e) => setFilter('size', e.target.value)}
          className={FILTER_SELECT_CLASS}
        >
          <option value="">All sizes</option>
          {SIZE_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {SIZE_LABEL[s]}
            </option>
          ))}
        </select>

        <div className="ml-auto inline-flex overflow-hidden rounded-md border border-sand">
          <button
            type="button"
            onClick={() =>
              navigate({ search: (prev) => ({ ...prev, view: undefined }), replace: true })
            }
            aria-pressed={view === 'list'}
            className={`px-3 py-1 text-sm font-medium ${
              view === 'list'
                ? 'bg-moss-ink text-white'
                : 'bg-surface text-ink-soft hover:bg-surface-2'
            }`}
          >
            List
          </button>
          <button
            type="button"
            onClick={() =>
              navigate({ search: (prev) => ({ ...prev, view: 'board' }), replace: true })
            }
            aria-pressed={view === 'board'}
            className={`border-l border-sand px-3 py-1 text-sm font-medium ${
              view === 'board'
                ? 'bg-moss-ink text-white'
                : 'bg-surface text-ink-soft hover:bg-surface-2'
            }`}
          >
            Board
          </button>
        </div>
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add task">
        <form onSubmit={onCreate} className="flex flex-col gap-3">
          <div>
            <label htmlFor="task-title" className="block text-xs font-medium text-ink-soft">
              Title
            </label>
            <input
              id="task-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-md border border-sand px-2 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-harbor focus-visible:ring-offset-1"
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="flex-1">
              <label htmlFor="task-project" className="block text-xs font-medium text-ink-soft">
                Project
              </label>
              <select
                id="task-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="mt-1 w-full rounded-md border border-sand px-2 py-1.5 text-sm"
              >
                <option value="">No project</option>
                {projects?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.key} · {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-priority" className="block text-xs font-medium text-ink-soft">
                Priority
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="mt-1 rounded-md border border-sand px-2 py-1.5 text-sm"
              >
                {PRIORITY_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-size" className="block text-xs font-medium text-ink-soft">
                Size
              </label>
              <select
                id="task-size"
                value={size}
                onChange={(e) => setSize(e.target.value as TaskSize | '')}
                className="mt-1 rounded-md border border-sand px-2 py-1.5 text-sm"
              >
                <option value="">No size</option>
                {SIZE_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {SIZE_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-1 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={createTask.isPending}>
              {createTask.isPending ? 'Adding…' : 'Add task'}
            </Button>
          </div>
        </form>
      </Modal>

      <div className="mt-4">
        {isLoading && <p className="text-sm text-ink-faint">Loading…</p>}
        {visibleTasks && view === 'list' && (
          <TaskListGrouped
            tasks={visibleTasks}
            projectKeyById={projectKeyById}
            onProjectClick={(id) => isolateProject(id)}
          />
        )}
        {visibleTasks && view === 'board' && (
          <TaskBoard tasks={visibleTasks} projectKeyById={projectKeyById} />
        )}
      </div>
    </div>
  )
}
