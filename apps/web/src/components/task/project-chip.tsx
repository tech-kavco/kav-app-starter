import { getProjectColor } from '@/lib/project-color'
import { cn } from '@/lib/utils'

type ProjectChipProps = {
  projectId: string
  projectKey: string
  onClick?: (projectId: string) => void
  className?: string
}

// Colored by project (see lib/project-color.ts) so a row's project reads at
// a glance instead of requiring the reader to parse a gray key prefix.
// Clickable when a handler is given — sets the page's project filter.
export function ProjectChip({ projectId, projectKey, onClick, className }: ProjectChipProps) {
  const color = getProjectColor(projectId)
  const sharedClassName = cn(
    'inline-flex flex-none items-center rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold',
    className,
  )
  const style = { backgroundColor: color.bg, color: color.text }

  if (!onClick) {
    return (
      <span className={sharedClassName} style={style}>
        {projectKey}
      </span>
    )
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        e.preventDefault()
        onClick(projectId)
      }}
      title={`Filter by ${projectKey}`}
      className={cn(sharedClassName, 'hover:opacity-75')}
      style={style}
    >
      {projectKey}
    </button>
  )
}
