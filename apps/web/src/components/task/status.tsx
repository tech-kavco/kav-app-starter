import { STATUS_ORDER, type TaskStatus } from '@app/shared'
import { Check, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { cn } from '@/lib/utils'
import { useChangeTaskStatus, useDeleteTask } from '@/modules/task/task.queries'

export const STATUS_LABEL: Record<TaskStatus, string> = {
  backlog: 'Backlog',
  todo: 'Todo',
  in_progress: 'In Progress',
  done: 'Done',
  canceled: 'Canceled',
}

const STATUS_DOT_COLOR: Record<TaskStatus, string> = {
  backlog: 'bg-gray-300',
  todo: 'bg-gray-400',
  in_progress: 'bg-amber-500',
  done: 'bg-emerald-500',
  canceled: 'bg-gray-400',
}

export function StatusDot({ status }: { status: TaskStatus }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block h-2.5 w-2.5 flex-none rounded-full ${STATUS_DOT_COLOR[status]}`}
    />
  )
}

export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-gray-700">
      <StatusDot status={status} />
      {STATUS_LABEL[status]}
    </span>
  )
}

// Inline status-change control — every transition is legal (see
// docs/plans/task-module.md §2.1: reopening a task is a normal operation,
// so there's no transition matrix to enforce here).
export function StatusSelect({
  value,
  onChange,
  disabled,
}: {
  value: TaskStatus
  onChange: (status: TaskStatus) => void
  disabled?: boolean
}) {
  return (
    <select
      aria-label="Status"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as TaskStatus)}
      className="rounded-md border border-gray-300 px-2 py-1 text-sm disabled:opacity-50"
    >
      {STATUS_ORDER.map((s) => (
        <option key={s} value={s}>
          {STATUS_LABEL[s]}
        </option>
      ))}
    </select>
  )
}

// Status/delete popover for list/board rows — click the circle to change to
// any status or delete the task, instead of the old single-click "toggle
// done" behavior. Portal-rendered (like Modal) and positioned from the
// trigger's own bounding rect, so it escapes whichever row wrapper renders
// it (a dnd-kit drag-handle div, or a <Link>-wrapped row — see task-list.tsx
// and task-board-page.tsx) without needing wrapper-specific click plumbing.
export function TaskStatusCircle({
  taskId,
  taskTitle,
  status,
  className,
}: {
  taskId: string
  taskTitle: string
  status: TaskStatus
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const changeStatus = useChangeTaskStatus(taskId)
  const deleteTask = useDeleteTask()
  const isDone = status === 'done'

  // Closes on an outside click/tap or Escape, same idea as Modal's own
  // Escape handling — but this is a small anchored popover, not a
  // full-screen overlay, so it also closes on scroll (the fixed-position
  // coords captured at open time would otherwise drift away from the
  // trigger as the list scrolls under it).
  useEffect(() => {
    if (!open) return

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onScroll = () => setOpen(false)

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('scroll', onScroll, true)
    }
  }, [open])

  const openMenu = () => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect) setCoords({ top: rect.bottom + 4, left: rect.left })
    setOpen(true)
  }

  const onDeleteConfirm = async () => {
    try {
      await deleteTask.mutateAsync(taskId)
      toast.success('Task deleted')
      setConfirmDeleteOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete task')
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          e.preventDefault()
          if (open) setOpen(false)
          else openMenu()
        }}
        aria-haspopup="true"
        aria-expanded={open}
        title="Change status or delete"
        className={cn(
          'inline-flex h-4 w-4 flex-none items-center justify-center rounded-full border transition-colors',
          isDone
            ? 'border-moss bg-moss text-white'
            : 'border-sand-strong text-transparent hover:border-moss hover:text-moss',
          className,
        )}
      >
        <Check className="h-3 w-3" aria-hidden="true" strokeWidth={3} />
        <span className="sr-only">Task status</span>
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            style={{ position: 'fixed', top: coords.top, left: coords.left }}
            className="z-40 w-48 overflow-hidden rounded-md border border-sand bg-surface py-1 shadow-card"
          >
            {STATUS_ORDER.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setOpen(false)
                  if (s === status) return
                  changeStatus.mutate(
                    { status: s },
                    {
                      onError: (err) =>
                        toast.error(err instanceof Error ? err.message : 'Failed to change status'),
                    },
                  )
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-ink hover:bg-surface-2"
              >
                <StatusDot status={s} />
                {STATUS_LABEL[s]}
                {s === status && (
                  <Check className="ml-auto h-3.5 w-3.5 text-moss" aria-hidden="true" />
                )}
              </button>
            ))}
            <div className="my-1 border-t border-sand" />
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                setConfirmDeleteOpen(true)
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-rust hover:bg-rust-soft"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete task
            </button>
          </div>,
          document.body,
        )}

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete task"
        description={`Delete "${taskTitle}"? This can't be undone.`}
        confirmLabel="Delete"
        pending={deleteTask.isPending}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={onDeleteConfirm}
      />
    </>
  )
}
