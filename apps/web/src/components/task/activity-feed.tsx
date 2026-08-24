import type { AuditEvent, TaskComment } from '@app/shared'
import { STATUS_LABEL } from '@/components/task/status'

// Human-readable phrase for one audit_event row on a task. Comment actions
// never reach this — they're filtered out before rendering (see
// task-detail-page.tsx) since the comment body itself, not this audit row,
// is what's shown for those.
function activityMessage(event: AuditEvent): string {
  switch (event.action) {
    case 'task.create':
      return 'created this task'
    case 'task.status_change': {
      const from = event.fromStatus
        ? (STATUS_LABEL[event.fromStatus as keyof typeof STATUS_LABEL] ?? event.fromStatus)
        : '?'
      const to = event.toStatus
        ? (STATUS_LABEL[event.toStatus as keyof typeof STATUS_LABEL] ?? event.toStatus)
        : '?'
      return `changed status ${from} → ${to}`
    }
    case 'task.update':
      return 'updated this task'
    case 'task.attachment.create':
      return 'added an attachment'
    case 'task.delete':
      return 'deleted this task'
    default:
      return event.action
  }
}

function actorLabel(actorUserId: string | null, currentUserId: string | undefined): string {
  if (actorUserId && currentUserId && actorUserId === currentUserId) return 'You'
  return 'A team member'
}

type TimelineEntry =
  | { kind: 'activity'; at: string; event: AuditEvent }
  | { kind: 'comment'; at: string; comment: TaskComment }

export function ActivityFeed({
  events,
  comments,
  currentUserId,
  onDeleteComment,
  canDeleteComment,
}: {
  events: AuditEvent[]
  comments: TaskComment[]
  currentUserId: string | undefined
  onDeleteComment: (id: string) => void
  canDeleteComment: (comment: TaskComment) => boolean
}) {
  // Comment actions live in the audit trail too (accountability), but the
  // comment itself — not this row — is what renders here, or every comment
  // would show up twice. See docs/plans/task-module.md §2.7.
  const visibleEvents = events.filter((e) => !e.action.startsWith('task.comment.'))

  const entries: TimelineEntry[] = [
    ...visibleEvents.map(
      (event): TimelineEntry => ({ kind: 'activity', at: event.createdAt, event }),
    ),
    ...comments.map(
      (comment): TimelineEntry => ({ kind: 'comment', at: comment.createdAt, comment }),
    ),
  ].sort((a, b) => a.at.localeCompare(b.at))

  if (entries.length === 0) {
    return <p className="text-sm text-gray-500">No activity yet.</p>
  }

  return (
    <ul className="space-y-3">
      {entries.map((entry) => {
        if (entry.kind === 'activity') {
          return (
            <li
              key={`ev-${entry.event.id}`}
              className="flex items-baseline gap-2 text-sm text-gray-600"
            >
              <span className="text-gray-400">•</span>
              <span>
                <b className="font-medium text-gray-800">
                  {actorLabel(entry.event.actorUserId, currentUserId)}
                </b>{' '}
                {activityMessage(entry.event)}
              </span>
              <span className="ml-auto flex-none text-xs tabular-nums text-gray-400">
                {new Date(entry.at).toLocaleString()}
              </span>
            </li>
          )
        }
        const { comment } = entry
        return (
          <li key={`cm-${comment.id}`} className="rounded-md border border-gray-200 bg-gray-50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-700">
                {actorLabel(comment.authorId, currentUserId)}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-xs tabular-nums text-gray-400">
                  {new Date(comment.createdAt).toLocaleString()}
                </span>
                {canDeleteComment(comment) && (
                  <button
                    type="button"
                    onClick={() => onDeleteComment(comment.id)}
                    className="text-xs font-medium text-red-600 hover:text-red-800"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-gray-900">{comment.body}</p>
          </li>
        )
      })}
    </ul>
  )
}
