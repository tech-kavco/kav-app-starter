import { type ProjectStatus, projectStatus } from '@app/shared'

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  planned: 'Planned',
  active: 'Active',
  paused: 'Paused',
  completed: 'Completed',
  canceled: 'Canceled',
}

export const PROJECT_STATUS_BADGE_COLOR: Record<ProjectStatus, string> = {
  planned: 'text-gray-600 border-gray-300',
  active: 'text-emerald-700 border-emerald-300',
  paused: 'text-amber-700 border-amber-300',
  completed: 'text-blue-700 border-blue-300',
  canceled: 'text-gray-500 border-gray-300',
}

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return (
    <span
      className={`inline-block rounded-full border px-2 py-0.5 text-xs ${PROJECT_STATUS_BADGE_COLOR[status]}`}
    >
      {PROJECT_STATUS_LABEL[status]}
    </span>
  )
}

export function ProjectStatusSelect({
  value,
  onChange,
  disabled,
}: {
  value: ProjectStatus
  onChange: (status: ProjectStatus) => void
  disabled?: boolean
}) {
  return (
    <select
      aria-label="Status"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as ProjectStatus)}
      className="rounded-md border border-gray-300 px-2 py-1 text-sm disabled:opacity-50"
    >
      {projectStatus.options.map((s) => (
        <option key={s} value={s}>
          {PROJECT_STATUS_LABEL[s]}
        </option>
      ))}
    </select>
  )
}
