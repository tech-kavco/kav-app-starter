import { PRIORITY_RANK, type TaskPriority, taskPriority } from '@app/shared'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useUpdateTask } from '@/modules/task/task.queries'

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  none: 'No priority',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
}

// A visual scale, not just a color swap: none/low stay quiet plain text so
// they don't compete for attention, medium gets a blue pill, high a red
// pill, and urgent the same red inverted (solid fill) so it reads as one
// notch more severe than high rather than just "also red".
const PRIORITY_PILL_CLASS: Record<TaskPriority, string> = {
  none: 'text-ink-faint',
  low: 'text-ink-faint',
  medium: 'bg-harbor-soft text-harbor',
  high: 'bg-rust-soft text-rust',
  urgent: 'bg-rust text-white',
}

// Priorities ordered urgent-first for pickers — same ordering PRIORITY_RANK
// gives the API's sort, just read in the opposite (display) direction.
export const PRIORITY_OPTIONS: TaskPriority[] = [...taskPriority.options].sort(
  (a, b) => PRIORITY_RANK[a] - PRIORITY_RANK[b],
)

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  if (priority === 'none' || priority === 'low') {
    return <span className="text-xs font-medium text-ink-faint">{PRIORITY_LABEL[priority]}</span>
  }
  return (
    <span
      className={cn(
        'inline-flex items-center rounded px-1.5 py-0.5 text-xs font-semibold',
        PRIORITY_PILL_CLASS[priority],
      )}
    >
      {priority === 'urgent' ? '‼ ' : ''}
      {PRIORITY_LABEL[priority]}
    </span>
  )
}

// Inline priority editor for list/board rows — a native select disguised
// as the badge (see SizeInlineSelect's twin in size.tsx) so priority can
// change without opening the task detail.
export function PriorityInlineSelect({
  taskId,
  priority,
  className,
}: {
  taskId: string
  priority: TaskPriority
  className?: string
}) {
  const updateTask = useUpdateTask(taskId)
  const isQuiet = priority === 'none' || priority === 'low'

  return (
    <select
      aria-label="Priority"
      value={priority}
      disabled={updateTask.isPending}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onChange={(e) => {
        updateTask.mutate(
          { priority: e.target.value as TaskPriority },
          {
            onError: (err) =>
              toast.error(err instanceof Error ? err.message : 'Failed to change priority'),
          },
        )
      }}
      className={cn(
        'cursor-pointer appearance-none rounded px-1.5 py-0.5 text-xs font-semibold transition-opacity',
        'hover:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-harbor focus-visible:ring-offset-1 disabled:opacity-50',
        isQuiet ? 'bg-transparent font-medium text-ink-faint' : PRIORITY_PILL_CLASS[priority],
        className,
      )}
    >
      {PRIORITY_OPTIONS.map((p) => (
        <option key={p} value={p}>
          {p === 'urgent' ? '‼ ' : ''}
          {PRIORITY_LABEL[p]}
        </option>
      ))}
    </select>
  )
}

export function PrioritySelect({
  value,
  onChange,
  disabled,
}: {
  value: TaskPriority
  onChange: (priority: TaskPriority) => void
  disabled?: boolean
}) {
  return (
    <select
      aria-label="Priority"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as TaskPriority)}
      className="rounded-md border border-gray-300 px-2 py-1 text-sm disabled:opacity-50"
    >
      {PRIORITY_OPTIONS.map((p) => (
        <option key={p} value={p}>
          {PRIORITY_LABEL[p]}
        </option>
      ))}
    </select>
  )
}
