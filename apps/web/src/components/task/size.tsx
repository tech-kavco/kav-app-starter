import { type TaskSize, taskSize } from '@app/shared'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useUpdateTask } from '@/modules/task/task.queries'

export const SIZE_LABEL: Record<TaskSize, string> = {
  xs: 'XS',
  s: 'S',
  m: 'M',
  l: 'L',
  xl: 'XL',
  '2xl': '2XL',
}

// Declaration order is already smallest-to-largest — no rank map needed,
// unlike priority (see taskSize's comment in packages/shared).
export const SIZE_OPTIONS: TaskSize[] = [...taskSize.options]

// The chip itself grows with the size tier — a literal visual scale for a
// literal t-shirt-size metaphor, not just a differently-worded label.
const SIZE_CHIP_CLASS: Record<TaskSize, string> = {
  xs: 'px-1 py-0 text-[10px]',
  s: 'px-1.5 py-0 text-[10px]',
  m: 'px-1.5 py-0.5 text-xs',
  l: 'px-2 py-0.5 text-xs',
  xl: 'px-2 py-0.5 text-sm',
  '2xl': 'px-2.5 py-1 text-sm',
}

export function SizeBadge({ size }: { size: TaskSize | null }) {
  if (!size) return null
  return (
    <span
      className={cn(
        'inline-flex flex-none items-center rounded bg-surface-2 font-bold tabular-nums text-ink-soft',
        SIZE_CHIP_CLASS[size],
      )}
    >
      {SIZE_LABEL[size]}
    </span>
  )
}

// Inline size editor for list/board rows — a native select disguised as
// the badge so picking a size doesn't require opening the task detail.
// Renders the "—" placeholder even when unset (unlike SizeBadge, which
// renders nothing) so there's still something to click to set one.
export function SizeInlineSelect({
  taskId,
  size,
  className,
}: {
  taskId: string
  size: TaskSize | null
  className?: string
}) {
  const updateTask = useUpdateTask(taskId)

  return (
    <select
      aria-label="Size"
      value={size ?? ''}
      disabled={updateTask.isPending}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onChange={(e) => {
        const next = e.target.value ? (e.target.value as TaskSize) : null
        updateTask.mutate(
          { size: next },
          {
            onError: (err) =>
              toast.error(err instanceof Error ? err.message : 'Failed to change size'),
          },
        )
      }}
      className={cn(
        'flex-none cursor-pointer appearance-none rounded bg-surface-2 text-center font-bold tabular-nums text-ink-soft transition-opacity',
        'hover:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-harbor focus-visible:ring-offset-1 disabled:opacity-50',
        size ? SIZE_CHIP_CLASS[size] : 'px-1 py-0 text-[10px] text-ink-faint',
        className,
      )}
    >
      <option value="">–</option>
      {SIZE_OPTIONS.map((s) => (
        <option key={s} value={s}>
          {SIZE_LABEL[s]}
        </option>
      ))}
    </select>
  )
}

export function SizeSelect({
  value,
  onChange,
  disabled,
}: {
  value: TaskSize | null
  onChange: (size: TaskSize | null) => void
  disabled?: boolean
}) {
  return (
    <select
      aria-label="Size"
      value={value ?? ''}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value ? (e.target.value as TaskSize) : null)}
      className="rounded-md border border-gray-300 px-2 py-1 text-sm disabled:opacity-50"
    >
      <option value="">No size</option>
      {SIZE_OPTIONS.map((s) => (
        <option key={s} value={s}>
          {SIZE_LABEL[s]}
        </option>
      ))}
    </select>
  )
}
