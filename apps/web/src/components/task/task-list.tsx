import { PRIORITY_RANK, STATUS_ORDER, type Task, type TaskStatus } from '@app/shared'
import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Link, useNavigate } from '@tanstack/react-router'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { DueDateInlineInput } from '@/components/task/due-date'
import { PriorityInlineSelect } from '@/components/task/priority'
import { ProjectChip } from '@/components/task/project-chip'
import { SizeInlineSelect } from '@/components/task/size'
import { STATUS_LABEL, StatusDot, TaskStatusCircle } from '@/components/task/status'
import { TodayToggle } from '@/components/task/today-toggle'
import { getDueUrgency } from '@/lib/task-due'
import { isInteractiveElement } from '@/lib/utils'
import { useMoveTask } from '@/modules/task/task.queries'

// 'deadline' (the default) always wins on load — nearest due date first,
// priority as the tiebreaker, same as compareByDeadlineAndPriority below.
// 'manual' is the original drag-and-drop-ordered behavior (sortKey from the
// API). The two are mutually exclusive: sorting by deadline on every render
// would fight a manual drag (the row would just snap back to its
// deadline-sorted position), so dragging is disabled while sortMode is
// 'deadline' — see SortableRow's `disabled` below.
type SortMode = 'manual' | 'deadline'

// Nearest deadline first; tasks with no due date sort after every dated
// task (there's nothing to rank them by), then by priority. Same-date (or
// both-undated) ties break on priority — urgent first, per PRIORITY_RANK.
function compareByDeadlineAndPriority(a: Task, b: Task): number {
  if (a.dueAt && b.dueAt) {
    if (a.dueAt !== b.dueAt) return a.dueAt < b.dueAt ? -1 : 1
  } else if (a.dueAt || b.dueAt) {
    return a.dueAt ? -1 : 1
  }
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
}

function sortByDeadline(tasks: Task[]): Task[] {
  return [...tasks].sort(compareByDeadlineAndPriority)
}

// Due today, tomorrow, or the day after — reuses due-date.tsx's own urgency
// window (getDueUrgency's non-null cases) rather than a second threshold, so
// the row highlight and the due-date text color never disagree about what
// counts as "soon".
function isUrgent(task: Task): boolean {
  return getDueUrgency(task.dueAt, task.status) !== null
}

type Columns = Record<TaskStatus, Task[]>
type SubtasksByParent = Map<string, Task[]>

function groupByStatus(tasks: Task[]): Columns {
  const columns = Object.fromEntries(STATUS_ORDER.map((s) => [s, [] as Task[]])) as Columns
  for (const t of tasks) columns[t.status].push(t)
  return columns
}

// Sub-tasks nest under their parent row (expand/collapse) rather than
// getting their own column slot. A sub-task whose parent didn't survive the
// current filter (e.g. filtering to a status the parent doesn't match) falls
// back to top-level so it isn't silently dropped from the list.
function partitionTasks(tasks: Task[]): { topLevel: Task[]; subtasksByParent: SubtasksByParent } {
  const ids = new Set(tasks.map((t) => t.id))
  const topLevel: Task[] = []
  const subtasksByParent: SubtasksByParent = new Map()
  for (const t of tasks) {
    if (t.parentTaskId && ids.has(t.parentTaskId)) {
      const siblings = subtasksByParent.get(t.parentTaskId)
      if (siblings) siblings.push(t)
      else subtasksByParent.set(t.parentTaskId, [t])
    } else {
      topLevel.push(t)
    }
  }
  return { topLevel, subtasksByParent }
}

// A task pinned for today is shown once, in TodaySection — hiding it from
// its status group (and from a parent's nested sub-task list, if it's a
// sub-task) keeps it from appearing twice on the page. Matches TodaySection's
// own inclusion filter below.
function isPinnedToday(task: Task): boolean {
  return task.pickedForToday && task.status !== 'done' && task.status !== 'canceled'
}

// Sub-tasks to render nested under `parentId` — excludes ones pinned for
// today, since those already get their own TodaySection row.
function visibleSubtasks(subtasksByParent: SubtasksByParent, parentId: string): Task[] {
  return (subtasksByParent.get(parentId) ?? []).filter((t) => !isPinnedToday(t))
}

// Which group (by status) currently contains this id — the id is either a
// task's own id, or a group's own droppable id (STATUS_ORDER's string
// values), which lets dropping into an empty/collapsed group resolve too.
// Same trick task-board-page.tsx uses.
function findContainer(id: string, columns: Columns): TaskStatus | undefined {
  if ((STATUS_ORDER as readonly string[]).includes(id)) return id as TaskStatus
  for (const status of STATUS_ORDER) {
    if (columns[status].some((t) => t.id === id)) return status
  }
  return undefined
}

type RowProps = {
  task: Task
  projectKeyById: Map<string, string>
  onProjectClick?: (projectId: string) => void
}

// Sub-task expand/collapse — a count badge at the trailing edge of the row
// rather than a chevron next to the done circle, so it reads as part of the
// row's own metadata rather than a structural control. Renders nothing when
// there are no sub-tasks to show.
function SubtaskCountToggle({
  count,
  expanded,
  onToggle,
}: {
  count: number
  expanded: boolean
  onToggle: () => void
}) {
  if (count === 0) return null

  return (
    <button
      type="button"
      onClick={(e) => {
        // Belt-and-suspenders like TaskStatusCircle/TodayToggle: rows render
        // this inside either a dnd-kit drag-handle div or a <Link>, so stop
        // the click from bubbling into onOpen/navigation.
        e.stopPropagation()
        e.preventDefault()
        onToggle()
      }}
      aria-expanded={expanded}
      aria-label={expanded ? 'Collapse sub-tasks' : 'Expand sub-tasks'}
      className="flex flex-none items-center gap-0.5 rounded px-1 py-0.5 text-ink-faint hover:bg-surface-2 hover:text-ink"
    >
      {expanded ? (
        <ChevronDown className="h-3 w-3" aria-hidden="true" />
      ) : (
        <ChevronRight className="h-3 w-3" aria-hidden="true" />
      )}
      <span className="tabular-nums text-[11px]">{count}</span>
    </button>
  )
}

function RowBody({
  task,
  projectKeyById,
  onProjectClick,
  subtaskCount = 0,
  expanded = false,
  onToggleExpand,
}: RowProps & { subtaskCount?: number; expanded?: boolean; onToggleExpand?: () => void }) {
  return (
    <>
      <TaskStatusCircle taskId={task.id} taskTitle={task.title} status={task.status} />
      {task.number !== null && task.projectId ? (
        <ProjectChip
          projectId={task.projectId}
          projectKey={`${projectKeyById.get(task.projectId) ?? '?'}-${task.number}`}
          onClick={onProjectClick}
        />
      ) : (
        <span className="w-16 flex-none" />
      )}
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="min-w-0 truncate">{task.title}</span>
        {onToggleExpand && (
          <SubtaskCountToggle count={subtaskCount} expanded={expanded} onToggle={onToggleExpand} />
        )}
      </span>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: absorbs clicks in the gaps between the inline editors below so they can't fall through to the row's open-detail handler */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: no new functionality — the nested selects/inputs are already independently keyboard-operable */}
      <span className="flex flex-none items-center gap-3" onClick={(e) => e.stopPropagation()}>
        <SizeInlineSelect taskId={task.id} size={task.size} />
        <PriorityInlineSelect taskId={task.id} priority={task.priority} />
        <DueDateInlineInput
          taskId={task.id}
          dueAt={task.dueAt}
          status={task.status}
          className="w-[6.5rem] flex-none text-right"
        />
        <TodayToggle taskId={task.id} pickedForToday={task.pickedForToday} />
      </span>
    </>
  )
}

// Draggable + clickable row for a status group. A <div role="button"> rather
// than a real <button> — RowBody nests its own interactive controls
// (TodayToggle, a clickable ProjectChip), and a <button> can't legally
// contain another <button> — but it keeps full button semantics (keyboard
// activation, dnd-kit's pointer listeners as the drag handle) by hand.
function SortableRow({
  task,
  projectKeyById,
  onProjectClick,
  subtaskCount,
  expanded,
  onToggleExpand,
  dragDisabled,
}: RowProps & {
  subtaskCount: number
  expanded: boolean
  onToggleExpand: () => void
  dragDisabled: boolean
}) {
  const navigate = useNavigate()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: dragDisabled,
  })
  const onOpen = () => navigate({ to: '/app/work/tasks/$id', params: { id: task.id } })
  const urgent = isUrgent(task)

  return (
    <li>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: this is dnd-kit's drag handle, a real <button> can't nest RowBody's own buttons */}
      <div
        ref={setNodeRef}
        style={{ transform: CSS.Transform.toString(transform), transition }}
        {...attributes}
        {...listeners}
        onClick={(e) => {
          if (isInteractiveElement(e.target)) return
          onOpen()
        }}
        onKeyDown={(e) => {
          if (isInteractiveElement(e.target)) return
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpen()
          }
        }}
        className={`flex w-full items-center gap-3 px-4 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-harbor focus-visible:ring-offset-1 ${
          dragDisabled ? '' : 'cursor-grab active:cursor-grabbing'
        } ${
          urgent ? 'bg-rust-soft/50 hover:bg-rust-soft/80' : 'hover:bg-surface-2'
        } ${task.status === 'canceled' ? 'text-ink-faint line-through' : 'text-ink'} ${
          isDragging ? 'opacity-40' : ''
        }`}
      >
        <RowBody
          task={task}
          projectKeyById={projectKeyById}
          onProjectClick={onProjectClick}
          subtaskCount={subtaskCount}
          expanded={expanded}
          onToggleExpand={onToggleExpand}
        />
      </div>
    </li>
  )
}

// Nested sub-task row shown under its parent when expanded — not part of
// the status group's SortableContext (sub-tasks aren't independently
// draggable), so it's a plain <Link> row (same shape as TodaySection's
// rows below) rather than a useSortable drag handle.
function SubtaskRow({ task, projectKeyById, onProjectClick }: RowProps) {
  const urgent = isUrgent(task)

  return (
    <li>
      <Link
        to="/app/work/tasks/$id"
        params={{ id: task.id }}
        className={`flex items-center gap-3 py-2 pl-11 pr-4 text-sm ${
          urgent ? 'bg-rust-soft/50 hover:bg-rust-soft/80' : 'hover:bg-surface-2'
        } ${task.status === 'canceled' ? 'text-ink-faint line-through' : 'text-ink'}`}
      >
        <RowBody task={task} projectKeyById={projectKeyById} onProjectClick={onProjectClick} />
      </Link>
    </li>
  )
}

function StatusGroup({
  status,
  tasks,
  projectKeyById,
  onProjectClick,
  collapsed,
  onToggle,
  subtasksByParent,
  expandedTaskIds,
  onToggleExpand,
  sortMode,
}: {
  status: TaskStatus
  tasks: Task[]
  projectKeyById: Map<string, string>
  onProjectClick?: (projectId: string) => void
  collapsed: boolean
  onToggle: () => void
  subtasksByParent: SubtasksByParent
  expandedTaskIds: Set<string>
  onToggleExpand: (taskId: string) => void
  sortMode: SortMode
}) {
  // The whole group (header + list) is the droppable target, not just the
  // list — that way a collapsed group (list unmounted) can still be dropped
  // onto via its header, same as an empty group.
  const { setNodeRef } = useDroppable({ id: status })

  return (
    <div ref={setNodeRef}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        className="flex w-full items-center gap-2 bg-surface-2 px-4 py-1.5 text-xs font-semibold text-ink-soft hover:bg-sand/40"
      >
        {collapsed ? (
          <ChevronRight className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
        )}
        <StatusDot status={status} />
        {STATUS_LABEL[status]}
        <span className="tabular-nums text-ink-faint">{tasks.length}</span>
      </button>
      {!collapsed && (
        <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          <ul className="divide-y divide-surface-2">
            {tasks.map((t) => {
              const subtasks = visibleSubtasks(subtasksByParent, t.id)
              const expanded = expandedTaskIds.has(t.id)
              return (
                <Fragment key={t.id}>
                  <SortableRow
                    task={t}
                    projectKeyById={projectKeyById}
                    onProjectClick={onProjectClick}
                    subtaskCount={subtasks.length}
                    expanded={expanded}
                    onToggleExpand={() => onToggleExpand(t.id)}
                    dragDisabled={sortMode === 'deadline'}
                  />
                  {expanded &&
                    subtasks.map((s) => (
                      <SubtaskRow
                        key={s.id}
                        task={s}
                        projectKeyById={projectKeyById}
                        onProjectClick={onProjectClick}
                      />
                    ))}
                </Fragment>
              )
            })}
          </ul>
        </SortableContext>
      )}
    </div>
  )
}

// Pinned, read-only pickup list — whatever you've manually picked via the
// sun toggle (RowBody's TodayToggle), independent of due date, so it holds
// exactly what you decided to prioritize rather than a heuristic's guess.
// Not part of the drag-and-drop below: it's a view onto the same tasks, not
// a separate list, so dragging within it would be ambiguous about which
// group's order it's editing. A task shown here is hidden from its status
// group below (see isPinnedToday) so it isn't listed twice.
function TodaySection({
  tasks,
  projectKeyById,
  onProjectClick,
  subtasksByParent,
  expandedTaskIds,
  onToggleExpand,
  sortMode,
}: {
  tasks: Task[]
  projectKeyById: Map<string, string>
  onProjectClick?: (projectId: string) => void
  subtasksByParent: SubtasksByParent
  expandedTaskIds: Set<string>
  onToggleExpand: (taskId: string) => void
  sortMode: SortMode
}) {
  const pinned = tasks.filter(isPinnedToday)
  const items = sortMode === 'deadline' ? sortByDeadline(pinned) : pinned
  if (items.length === 0) return null

  return (
    <div className="mb-4 overflow-hidden rounded-md border border-amber/40 bg-amber-soft">
      <div className="flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-amber">
        Today
        <span className="tabular-nums text-amber/70">{items.length}</span>
      </div>
      <ul className="divide-y divide-amber/15 bg-surface">
        {items.map((t) => {
          const subtasks = visibleSubtasks(subtasksByParent, t.id)
          const expanded = expandedTaskIds.has(t.id)
          const urgent = isUrgent(t)
          return (
            <Fragment key={t.id}>
              <li>
                <Link
                  to="/app/work/tasks/$id"
                  params={{ id: t.id }}
                  className={`flex items-center gap-3 px-4 py-2 text-sm text-ink ${
                    urgent ? 'bg-rust-soft/50 hover:bg-rust-soft/80' : 'hover:bg-surface-2'
                  }`}
                >
                  <RowBody
                    task={t}
                    projectKeyById={projectKeyById}
                    onProjectClick={onProjectClick}
                    subtaskCount={subtasks.length}
                    expanded={expanded}
                    onToggleExpand={() => onToggleExpand(t.id)}
                  />
                </Link>
              </li>
              {expanded &&
                subtasks.map((s) => (
                  <SubtaskRow
                    key={s.id}
                    task={s}
                    projectKeyById={projectKeyById}
                    onProjectClick={onProjectClick}
                  />
                ))}
            </Fragment>
          )
        })}
      </ul>
    </div>
  )
}

// Shared by the top-level Tasks page and a single project's detail page —
// same list, same grouping, just a different (or absent) project filter
// upstream. See docs/plans/task-module.md §3.5. Drag-and-drop mirrors
// task-board-page.tsx's TaskBoard — same useMoveTask contract, same
// local-column-state-then-refetch approach.
export function TaskListGrouped({
  tasks,
  projectKeyById,
  onProjectClick,
}: {
  tasks: Task[]
  projectKeyById: Map<string, string>
  onProjectClick?: (projectId: string) => void
}) {
  const { topLevel, subtasksByParent } = useMemo(() => partitionTasks(tasks), [tasks])
  // Pinned-today tasks render in TodaySection instead — see isPinnedToday.
  const columnTasks = useMemo(() => topLevel.filter((t) => !isPinnedToday(t)), [topLevel])
  const [columns, setColumns] = useState<Columns>(() => groupByStatus(columnTasks))
  const [activeId, setActiveId] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<Set<TaskStatus>>(() => new Set())
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(() => new Set())
  // Deadline-first by default (see SortMode's header comment) — a user who
  // wants to hand-order a column switches to Manual explicitly.
  const [sortMode, setSortMode] = useState<SortMode>('deadline')
  const moveTask = useMoveTask()

  useEffect(() => {
    setColumns(groupByStatus(columnTasks))
  }, [columnTasks])

  // `columns` stays in sortKey (drag) order regardless of sortMode — it's
  // what onDragEnd reads/writes below. displayColumns is the one actually
  // rendered: re-sorted by deadline on every render when sortMode is
  // 'deadline', left untouched (= columns) in 'manual'. Same idea for
  // subtasksByParent's per-parent arrays, so an expanded sub-task list
  // reflects the same order as its parent's column.
  const displayColumns = useMemo(() => {
    if (sortMode !== 'deadline') return columns
    const sorted = {} as Columns
    for (const status of STATUS_ORDER) sorted[status] = sortByDeadline(columns[status])
    return sorted
  }, [columns, sortMode])

  const displaySubtasksByParent = useMemo(() => {
    if (sortMode !== 'deadline') return subtasksByParent
    const sorted: SubtasksByParent = new Map()
    for (const [parentId, children] of subtasksByParent) {
      sorted.set(parentId, sortByDeadline(children))
    }
    return sorted
  }, [subtasksByParent, sortMode])

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))
  const activeTask = activeId ? tasks.find((t) => t.id === activeId) : null

  const toggleCollapsed = (status: TaskStatus) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(status)) next.delete(status)
      else next.add(status)
      return next
    })
  }

  const toggleExpanded = (taskId: string) => {
    setExpandedTaskIds((prev) => {
      const next = new Set(prev)
      if (next.has(taskId)) next.delete(taskId)
      else next.add(taskId)
      return next
    })
  }

  const onDragStart = (event: DragStartEvent) => {
    if (sortMode === 'deadline') return // rows are non-sortable in this mode; see SortableRow's `disabled`
    setActiveId(String(event.active.id))
  }

  const onDragEnd = (event: DragEndEvent) => {
    setActiveId(null)
    if (sortMode === 'deadline') return
    const { active, over } = event
    if (!over) return
    const activeTaskId = String(active.id)
    const overId = String(over.id)

    const sourceStatus = findContainer(activeTaskId, columns)
    const destStatus = findContainer(overId, columns)
    if (!sourceStatus || !destStatus) return

    const sourceItems = columns[sourceStatus]
    const draggedTask = sourceItems.find((t) => t.id === activeTaskId)
    if (!draggedTask) return

    const destItemsBefore = sourceStatus === destStatus ? sourceItems : columns[destStatus]
    let destIndex = destItemsBefore.findIndex((t) => t.id === overId)
    if (destIndex === -1) destIndex = destItemsBefore.length // dropped on the group itself

    const newSourceItems = sourceItems.filter((t) => t.id !== activeTaskId)
    const newDestItems = sourceStatus === destStatus ? newSourceItems.slice() : [...destItemsBefore]
    if (sourceStatus === destStatus) {
      const originalIndex = sourceItems.findIndex((t) => t.id === activeTaskId)
      if (originalIndex < destIndex) destIndex -= 1
    }
    newDestItems.splice(destIndex, 0, { ...draggedTask, status: destStatus })

    setColumns({
      ...columns,
      [sourceStatus]: sourceStatus === destStatus ? newDestItems : newSourceItems,
      [destStatus]: newDestItems,
    })

    const prevTask = newDestItems[destIndex - 1]
    const nextTask = newDestItems[destIndex + 1]
    moveTask.mutate(
      {
        id: activeTaskId,
        input: {
          status: destStatus,
          prevTaskId: prevTask?.id ?? null,
          nextTaskId: nextTask?.id ?? null,
        },
      },
      {
        onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to move task'),
      },
    )
  }

  if (tasks.length === 0) {
    return <p className="p-4 text-sm text-ink-faint">No tasks.</p>
  }

  const nonEmptyStatuses = STATUS_ORDER.filter((s) => columns[s].length > 0)

  return (
    <div>
      <div className="mb-3 flex items-center justify-end gap-2">
        <span className="text-xs font-medium text-ink-faint">Sort</span>
        <div className="inline-flex overflow-hidden rounded-md border border-sand">
          <button
            type="button"
            onClick={() => setSortMode('deadline')}
            aria-pressed={sortMode === 'deadline'}
            title="Nearest deadline first, priority as tiebreaker"
            className={`px-2.5 py-1 text-xs font-medium ${
              sortMode === 'deadline'
                ? 'bg-moss-ink text-white'
                : 'bg-surface text-ink-soft hover:bg-surface-2'
            }`}
          >
            Deadline
          </button>
          <button
            type="button"
            onClick={() => setSortMode('manual')}
            aria-pressed={sortMode === 'manual'}
            title="Drag and drop to reorder"
            className={`border-l border-sand px-2.5 py-1 text-xs font-medium ${
              sortMode === 'manual'
                ? 'bg-moss-ink text-white'
                : 'bg-surface text-ink-soft hover:bg-surface-2'
            }`}
          >
            Manual
          </button>
        </div>
      </div>
      <TodaySection
        tasks={tasks}
        projectKeyById={projectKeyById}
        onProjectClick={onProjectClick}
        subtasksByParent={displaySubtasksByParent}
        expandedTaskIds={expandedTaskIds}
        onToggleExpand={toggleExpanded}
        sortMode={sortMode}
      />
      <DndContext
        sensors={sensors}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        {nonEmptyStatuses.length > 0 && (
          <div className="divide-y divide-sand overflow-hidden rounded-md border border-sand bg-surface">
            {nonEmptyStatuses.map((status) => (
              <StatusGroup
                key={status}
                status={status}
                tasks={displayColumns[status]}
                projectKeyById={projectKeyById}
                onProjectClick={onProjectClick}
                collapsed={collapsed.has(status)}
                onToggle={() => toggleCollapsed(status)}
                subtasksByParent={displaySubtasksByParent}
                expandedTaskIds={expandedTaskIds}
                sortMode={sortMode}
                onToggleExpand={toggleExpanded}
              />
            ))}
          </div>
        )}
        <DragOverlay>
          {activeTask && (
            <div className="w-[600px] max-w-full rounded-md border border-sand-strong bg-surface px-4 py-2 shadow-card">
              <div className="flex items-center gap-3 text-sm text-ink">
                <RowBody task={activeTask} projectKeyById={projectKeyById} />
              </div>
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  )
}
