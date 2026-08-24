import { Sun } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useUpdateTask } from '@/modules/task/task.queries'

// Manual daily pickup — independent of dueAt (see lib/task-due.ts). Filled
// sun when picked, outline when not; click toggles, never navigates.
export function TodayToggle({
  taskId,
  pickedForToday,
  className,
}: {
  taskId: string
  pickedForToday: boolean
  className?: string
}) {
  const updateTask = useUpdateTask(taskId)

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        e.preventDefault()
        updateTask.mutate(
          { pickedForToday: !pickedForToday },
          {
            onError: (err) =>
              toast.error(err instanceof Error ? err.message : 'Failed to update task'),
          },
        )
      }}
      disabled={updateTask.isPending}
      aria-pressed={pickedForToday}
      title={pickedForToday ? 'Picked for today' : 'Pick for today'}
      className={cn(
        'inline-flex flex-none items-center justify-center rounded p-0.5 transition-colors disabled:opacity-50',
        pickedForToday ? 'text-amber hover:text-amber/70' : 'text-ink-faint/50 hover:text-amber',
        className,
      )}
    >
      <Sun className="h-4 w-4" fill={pickedForToday ? 'currentColor' : 'none'} aria-hidden="true" />
      <span className="sr-only">{pickedForToday ? 'Picked for today' : 'Pick for today'}</span>
    </button>
  )
}
