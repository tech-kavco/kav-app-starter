import type { TaskStatus } from '@app/shared'
import { toast } from 'sonner'
import { formatShortDueDate, getDueUrgency } from '@/lib/task-due'
import { cn } from '@/lib/utils'
import { useUpdateTask } from '@/modules/task/task.queries'

const URGENCY_CLASS: Record<'overdue' | 'today' | 'soon', string> = {
  overdue: 'font-semibold text-rust',
  today: 'font-semibold text-amber',
  soon: 'text-amber',
}

export function DueDateLabel({
  dueAt,
  status,
  className,
}: {
  dueAt: string | null
  status: TaskStatus
  className?: string
}) {
  if (!dueAt) return <span className={cn('flex-none', className)} />

  const urgency = getDueUrgency(dueAt, status)
  return (
    <span
      className={cn('tabular-nums', urgency ? URGENCY_CLASS[urgency] : 'text-ink-faint', className)}
    >
      {formatShortDueDate(dueAt)}
    </span>
  )
}

// Inline due-date editor for list/board rows — a native date input
// (same widget the detail page's Due date field uses) styled to sit
// quietly in a row, so the date can change without opening the task
// detail. Always rendered, even with no date set, so there's something to
// click to add one — unlike DueDateLabel, which renders an empty spacer.
export function DueDateInlineInput({
  taskId,
  dueAt,
  status,
  className,
}: {
  taskId: string
  dueAt: string | null
  status: TaskStatus
  className?: string
}) {
  const updateTask = useUpdateTask(taskId)
  const urgency = dueAt ? getDueUrgency(dueAt, status) : null

  return (
    <input
      type="date"
      aria-label="Due date"
      value={dueAt ? dueAt.slice(0, 10) : ''}
      disabled={updateTask.isPending}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onChange={(e) => {
        const value = e.target.value
        updateTask.mutate(
          { dueAt: value ? new Date(value).toISOString() : null },
          {
            onError: (err) =>
              toast.error(err instanceof Error ? err.message : 'Failed to change due date'),
          },
        )
      }}
      className={cn(
        'cursor-pointer rounded border border-transparent bg-transparent px-1 py-0.5 text-xs tabular-nums transition-colors',
        'hover:border-sand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-harbor focus-visible:ring-offset-1 disabled:opacity-50',
        urgency ? URGENCY_CLASS[urgency] : 'text-ink-faint',
        className,
      )}
    />
  )
}
