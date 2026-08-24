import type { Task, TaskStatus } from '@app/shared'
import { STATUS_ORDER } from '@app/shared'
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
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { DueDateInlineInput } from '@/components/task/due-date'
import { PriorityInlineSelect } from '@/components/task/priority'
import { ProjectChip } from '@/components/task/project-chip'
import { SizeInlineSelect } from '@/components/task/size'
import { STATUS_LABEL, TaskStatusCircle } from '@/components/task/status'
import { isInteractiveElement } from '@/lib/utils'
import { useMoveTask } from '@/modules/task/task.queries'

type Columns = Record<TaskStatus, Task[]>

function groupByStatus(tasks: Task[]): Columns {
  const columns = Object.fromEntries(STATUS_ORDER.map((s) => [s, [] as Task[]])) as Columns
  for (const t of tasks) columns[t.status].push(t)
  return columns
}

// Which column (by status) currently contains this id — the id is either a
// task's own id, or a column's own droppable id (STATUS_ORDER's string
// values), which lets dropping into an empty column resolve too.
function findContainer(id: string, columns: Columns): TaskStatus | undefined {
  if ((STATUS_ORDER as readonly string[]).includes(id)) return id as TaskStatus
  for (const status of STATUS_ORDER) {
    if (columns[status].some((t) => t.id === id)) return status
  }
  return undefined
}

function CardBody({ task, projectKeyById }: { task: Task; projectKeyById: Map<string, string> }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <TaskStatusCircle taskId={task.id} taskTitle={task.title} status={task.status} />
        {task.number !== null && task.projectId && (
          <ProjectChip
            projectId={task.projectId}
            projectKey={`${projectKeyById.get(task.projectId) ?? '?'}-${task.number}`}
          />
        )}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: keeps this control's click from falling through to the card's open-detail handler */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: no new functionality — the nested select/input is already independently keyboard-operable */}
        <span className="ml-auto" onClick={(e) => e.stopPropagation()}>
          <PriorityInlineSelect taskId={task.id} priority={task.priority} />
        </span>
      </div>
      <p className="text-sm leading-snug text-ink">{task.title}</p>
      <div className="flex items-center gap-1.5">
        {/* biome-ignore lint/a11y/noStaticElementInteractions: keeps this control's click from falling through to the card's open-detail handler */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: no new functionality — the nested select/input is already independently keyboard-operable */}
        <span onClick={(e) => e.stopPropagation()}>
          <SizeInlineSelect taskId={task.id} size={task.size} />
        </span>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: keeps this control's click from falling through to the card's open-detail handler */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: no new functionality — the nested select/input is already independently keyboard-operable */}
        <span className="ml-auto" onClick={(e) => e.stopPropagation()}>
          <DueDateInlineInput taskId={task.id} dueAt={task.dueAt} status={task.status} />
        </span>
      </div>
    </div>
  )
}

function SortableCard({
  task,
  projectKeyById,
}: {
  task: Task
  projectKeyById: Map<string, string>
}) {
  const navigate = useNavigate()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
  })
  const onOpen = () => navigate({ to: '/app/work/tasks/$id', params: { id: task.id } })

  return (
    // A <div role="button">, not a real <button>: CardBody nests its own
    // interactive TaskStatusCircle, and a <button> can't legally contain
    // another <button> — same constraint task-list.tsx's SortableRow works
    // around, kept here for parity now that the card has an inner control.
    // biome-ignore lint/a11y/noStaticElementInteractions: dnd-kit's drag handle, see comment above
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
      className={`w-full cursor-grab rounded-md border border-sand bg-surface p-2 text-left shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-harbor focus-visible:ring-offset-1 active:cursor-grabbing ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      <CardBody task={task} projectKeyById={projectKeyById} />
    </div>
  )
}

function Column({
  status,
  tasks,
  projectKeyById,
}: {
  status: TaskStatus
  tasks: Task[]
  projectKeyById: Map<string, string>
}) {
  const { setNodeRef } = useDroppable({ id: status })
  return (
    <div className="flex w-64 flex-none flex-col gap-1.5">
      <div className="flex items-center gap-2 px-1 text-xs font-semibold text-ink-soft">
        {STATUS_LABEL[status]}
        <span className="tabular-nums text-ink-faint">{tasks.length}</span>
      </div>
      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="flex min-h-[40px] flex-col gap-1.5">
          {tasks.map((t) => (
            <SortableCard key={t.id} task={t} projectKeyById={projectKeyById} />
          ))}
        </div>
      </SortableContext>
    </div>
  )
}

// Same task set as TaskListGrouped, just laid out as draggable columns
// instead of grouped rows — see docs/plans/task-module.md §3.8.
export function TaskBoard({
  tasks,
  projectKeyById,
}: {
  tasks: Task[]
  projectKeyById: Map<string, string>
}) {
  const [columns, setColumns] = useState<Columns>(() => groupByStatus(tasks))
  const [activeId, setActiveId] = useState<string | null>(null)
  const moveTask = useMoveTask()

  // Re-sync from fresh query data (initial load, filter change, and the
  // refetch after a move settles) — see task.queries.ts's useMoveTask for
  // why there's no separate optimistic-cache path to reconcile here.
  useEffect(() => {
    setColumns(groupByStatus(tasks))
  }, [tasks])

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))

  const activeTask = activeId ? tasks.find((t) => t.id === activeId) : null

  const onDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id))
  }

  const onDragEnd = (event: DragEndEvent) => {
    setActiveId(null)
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
    if (destIndex === -1) destIndex = destItemsBefore.length // dropped on the column itself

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

  return (
    <DndContext
      sensors={sensors}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="flex gap-3 overflow-x-auto pb-2">
        {STATUS_ORDER.map((status) => (
          <Column
            key={status}
            status={status}
            tasks={columns[status]}
            projectKeyById={projectKeyById}
          />
        ))}
      </div>
      <DragOverlay>
        {activeTask && (
          <div className="w-64 rounded-md border border-sand-strong bg-surface p-2 shadow-card">
            <CardBody task={activeTask} projectKeyById={projectKeyById} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}
