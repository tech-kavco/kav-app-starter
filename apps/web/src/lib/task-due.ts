import type { TaskStatus } from '@app/shared'

export type DueUrgency = 'overdue' | 'today' | 'soon'

// Only open work can be "overdue" — a done/canceled task's due date is just
// history, not something needing attention.
const OPEN_STATUSES = new Set<TaskStatus>(['backlog', 'todo', 'in_progress'])

// Calendar-day difference, ignoring time-of-day — a task due at any point
// "today" reads as due today, not overdue by a few hours.
function daysUntil(dueAt: string): number {
  const due = new Date(`${dueAt.slice(0, 10)}T00:00:00`)
  const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00`)
  return Math.round((due.getTime() - today.getTime()) / 86_400_000)
}

const SOON_WINDOW_DAYS = 2

export function getDueUrgency(dueAt: string | null, status: TaskStatus): DueUrgency | null {
  if (!dueAt || !OPEN_STATUSES.has(status)) return null
  const diff = daysUntil(dueAt)
  if (diff < 0) return 'overdue'
  if (diff === 0) return 'today'
  if (diff <= SOON_WINDOW_DAYS) return 'soon'
  return null
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

// "16 Aug" — no year. A task row is dense enough already (project, title,
// labels, size, priority) that the year is rarely worth the width; unlike
// the finance ledger's formatDate() (packages/shared money spans years),
// task due dates are almost always "soon".
export function formatShortDueDate(dueAt: string): string {
  const [, month, day] = dueAt.slice(0, 10).split('-').map(Number)
  if (!month || !day) return dueAt
  return `${day} ${SHORT_MONTHS[month - 1]}`
}
