import type { TaskPriority, TaskSize, TaskStatus } from '@app/shared'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ActivityFeed } from '@/components/task/activity-feed'
import { PrioritySelect } from '@/components/task/priority'
import { SizeSelect } from '@/components/task/size'
import { StatusDot, StatusSelect } from '@/components/task/status'
import { TodayToggle } from '@/components/task/today-toggle'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useSession } from '@/lib/auth'
import { useDebouncedSave } from '@/lib/use-debounced-save'
import { useProjects } from '@/modules/project/project.queries'
import {
  useAttachments,
  useChangeTaskStatus,
  useComments,
  useCreateComment,
  useCreateTask,
  useDeleteComment,
  useDeleteTask,
  useTask,
  useTaskActivity,
  useTasks,
  useUpdateTask,
  useUploadAttachment,
} from '@/modules/task/task.queries'
import { taskDetailRoute } from '@/router/routes'

export function TaskDetailPage() {
  const { id } = taskDetailRoute.useParams()
  const navigate = useNavigate()
  const { data: task, isLoading } = useTask(id)
  const { data: attachments } = useAttachments(id)
  const { data: projects } = useProjects()
  const { data: parent } = useTask(task?.parentTaskId ?? '')
  const { data: subtasks } = useTasks({ parentTaskId: id })
  const { data: comments } = useComments(id)
  const { data: activity } = useTaskActivity(id)
  const { data: session } = useSession()

  const changeStatus = useChangeTaskStatus(id)
  const updateTask = useUpdateTask(id)
  const deleteTask = useDeleteTask()
  const createTask = useCreateTask()
  const uploadAttachment = useUploadAttachment(id)
  const createComment = useCreateComment(id)
  const deleteComment = useDeleteComment(id)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [subtaskTitle, setSubtaskTitle] = useState('')
  const [commentBody, setCommentBody] = useState('')

  const [title, setTitle] = useState('')
  useEffect(() => {
    if (task) setTitle(task.title)
  }, [task])
  const saveTitle = useDebouncedSave((value) => {
    if (!task || value === task.title || value.trim() === '') return
    updateTask.mutate({ title: value })
  })

  const [description, setDescription] = useState('')
  useEffect(() => {
    if (task) setDescription(task.description ?? '')
  }, [task])
  const saveDescription = useDebouncedSave((value) => {
    if (!task || value === (task.description ?? '')) return
    updateTask.mutate({ description: value || null })
  })

  if (isLoading) return <p className="text-sm text-gray-500">Loading…</p>
  if (!task) return <p className="text-sm text-gray-500">Task not found.</p>

  const project = projects?.find((p) => p.id === task.projectId)
  const identifier = task.number !== null && project ? `${project.key}-${task.number}` : null

  const onStatusChange = async (status: TaskStatus) => {
    try {
      await changeStatus.mutateAsync({ status })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to change status')
    }
  }

  const onPriorityChange = async (priority: TaskPriority) => {
    try {
      await updateTask.mutateAsync({ priority })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to change priority')
    }
  }

  const onSizeChange = async (size: TaskSize | null) => {
    try {
      await updateTask.mutateAsync({ size })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to change size')
    }
  }

  const onProjectChange = async (projectId: string) => {
    try {
      await updateTask.mutateAsync({ projectId: projectId || null })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to move task')
    }
  }

  const onContactFieldBlur = async (
    field: 'contactName' | 'contactEmail' | 'contactPhone',
    value: string,
  ) => {
    const current = task[field] ?? ''
    if (value === current) return
    try {
      await updateTask.mutateAsync({ [field]: value || null })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update contact info')
    }
  }

  const onDueAtChange = async (value: string) => {
    try {
      await updateTask.mutateAsync({ dueAt: value ? new Date(value).toISOString() : null })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to change due date')
    }
  }

  const onAddComment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!commentBody.trim()) return
    try {
      await createComment.mutateAsync({ body: commentBody })
      setCommentBody('')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add comment')
    }
  }

  const onDeleteComment = async (commentId: string) => {
    try {
      await deleteComment.mutateAsync(commentId)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete comment')
    }
  }

  const onAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!subtaskTitle.trim()) return
    try {
      await createTask.mutateAsync({ title: subtaskTitle, parentTaskId: id })
      setSubtaskTitle('')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add sub-task')
    }
  }

  const onDelete = async () => {
    try {
      await deleteTask.mutateAsync(id)
      toast.success('Task deleted')
      if (project) {
        navigate({ to: '/app/work/projects/$id', params: { id: project.id } })
      } else {
        navigate({ to: '/app/work/tasks' })
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete task')
    }
  }

  const onUpload = async () => {
    const file = fileInputRef.current?.files?.[0]
    if (!file) return
    try {
      await uploadAttachment.mutateAsync(file)
      if (fileInputRef.current) fileInputRef.current.value = ''
      toast.success('Attachment uploaded')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to upload attachment')
    }
  }

  const doneCount = (subtasks ?? []).filter((t) => t.status === 'done').length

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="min-w-0">
        <div className="text-xs text-gray-500">
          {project && (
            <>
              <Link
                to="/app/work/projects/$id"
                params={{ id: project.id }}
                className="hover:underline"
              >
                {project.name}
              </Link>{' '}
              ›{' '}
            </>
          )}
          {parent && (
            <>
              <Link to="/app/work/tasks/$id" params={{ id: parent.id }} className="hover:underline">
                {parent.title}
              </Link>{' '}
              ›{' '}
            </>
          )}
          {identifier ?? 'Task'}
        </div>

        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            saveTitle(e.target.value)
          }}
          className="mt-2 w-full rounded-md border border-transparent px-1 py-1 text-xl font-semibold text-gray-900 hover:border-gray-200 focus:border-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-harbor focus-visible:ring-offset-1"
        />
        <textarea
          value={description}
          onChange={(e) => {
            setDescription(e.target.value)
            saveDescription(e.target.value)
          }}
          placeholder="Add a description…"
          rows={3}
          className="mt-1 w-full rounded-md border border-transparent px-1 py-1 text-sm text-gray-600 hover:border-gray-200 focus:border-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-harbor focus-visible:ring-offset-1"
        />

        <Card className="mt-4 p-4">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Sub-tasks
            </h2>
            {subtasks && subtasks.length > 0 && (
              <span className="tabular-nums text-xs text-gray-500">
                {doneCount} / {subtasks.length}
              </span>
            )}
          </div>
          <ul className="mt-2 divide-y divide-gray-100">
            {subtasks?.map((s) => (
              <li key={s.id}>
                <Link
                  to="/app/work/tasks/$id"
                  params={{ id: s.id }}
                  className="flex items-center gap-2 py-1.5 text-sm text-gray-800 hover:text-gray-950"
                >
                  <StatusDot status={s.status} />
                  <span className={s.status === 'done' ? 'text-gray-400 line-through' : ''}>
                    {s.title}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {!task.parentTaskId && (
            <form onSubmit={onAddSubtask} className="mt-2 flex gap-2">
              <input
                value={subtaskTitle}
                onChange={(e) => setSubtaskTitle(e.target.value)}
                placeholder="Add a sub-task…"
                className="flex-1 rounded-md border border-gray-300 px-2 py-1 text-sm"
              />
              <button
                type="submit"
                disabled={createTask.isPending}
                className="rounded-md border border-gray-300 px-3 py-1 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
              >
                Add
              </button>
            </form>
          )}
          {task.parentTaskId && (
            <p className="mt-2 text-xs text-gray-400">A sub-task can't itself have sub-tasks.</p>
          )}
        </Card>

        <Card className="mt-4 p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Attachments
          </h2>
          <ul className="mt-2 space-y-1">
            {attachments?.length === 0 && <p className="text-sm text-gray-500">No attachments.</p>}
            {attachments?.map((a) => (
              <li key={a.id}>
                <a
                  href={a.fileUrl}
                  className="text-sm text-blue-600 hover:underline"
                  target="_blank"
                  rel="noreferrer"
                >
                  {a.fileName}
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-center gap-2">
            <input ref={fileInputRef} type="file" className="text-sm" />
            <Button variant="secondary" onClick={onUpload} disabled={uploadAttachment.isPending}>
              Upload
            </Button>
          </div>
        </Card>

        <Card className="mt-4 p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Activity</h2>
          <div className="mt-3">
            <ActivityFeed
              events={activity ?? []}
              comments={comments ?? []}
              currentUserId={session?.user?.id}
              onDeleteComment={onDeleteComment}
              canDeleteComment={(comment) => comment.authorId === session?.user?.id}
            />
          </div>
          <form onSubmit={onAddComment} className="mt-3 flex gap-2">
            <textarea
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              placeholder="Leave a comment…"
              rows={2}
              className="flex-1 rounded-md border border-gray-300 px-2 py-1.5 text-sm"
            />
            <Button
              type="submit"
              variant="secondary"
              className="self-end"
              disabled={createComment.isPending}
            >
              Comment
            </Button>
          </form>
        </Card>
      </div>

      <aside className="space-y-4">
        <Card className="p-4">
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs text-gray-500">Status</dt>
              <dd className="mt-1">
                <StatusSelect
                  value={task.status}
                  onChange={onStatusChange}
                  disabled={changeStatus.isPending}
                />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Today</dt>
              <dd className="mt-1 flex items-center gap-1.5">
                <TodayToggle taskId={task.id} pickedForToday={task.pickedForToday} />
                <span className="text-sm text-ink-soft">
                  {task.pickedForToday ? 'Picked for today' : 'Not picked'}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Priority</dt>
              <dd className="mt-1">
                <PrioritySelect
                  value={task.priority}
                  onChange={onPriorityChange}
                  disabled={updateTask.isPending}
                />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Size</dt>
              <dd className="mt-1">
                <SizeSelect
                  value={task.size}
                  onChange={onSizeChange}
                  disabled={updateTask.isPending}
                />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Project</dt>
              <dd className="mt-1">
                {task.parentTaskId ? (
                  <span className="text-sm italic text-gray-500">Inherited from parent task</span>
                ) : (
                  <select
                    aria-label="Project"
                    value={task.projectId ?? ''}
                    onChange={(e) => onProjectChange(e.target.value)}
                    disabled={updateTask.isPending}
                    className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm disabled:opacity-50"
                  >
                    <option value="">No project</option>
                    {projects?.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.key} · {p.name}
                      </option>
                    ))}
                  </select>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Due date</dt>
              <dd className="mt-1">
                <input
                  type="date"
                  aria-label="Due date"
                  value={task.dueAt ? task.dueAt.slice(0, 10) : ''}
                  onChange={(e) => onDueAtChange(e.target.value)}
                  className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
                />
              </dd>
            </div>
          </dl>

          <div className="mt-4 border-t border-gray-100 pt-3">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
              Contact
              <span className="rounded border border-orange-300 px-1 text-[10px] font-bold text-orange-600">
                PII
              </span>
            </h3>
            <div className="mt-2 space-y-2">
              <input
                aria-label="Contact name"
                placeholder="Name"
                defaultValue={task.contactName ?? ''}
                onBlur={(e) => onContactFieldBlur('contactName', e.target.value)}
                className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
              />
              <input
                aria-label="Contact phone"
                placeholder="Phone"
                defaultValue={task.contactPhone ?? ''}
                onBlur={(e) => onContactFieldBlur('contactPhone', e.target.value)}
                className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
              />
              <input
                aria-label="Contact email"
                type="email"
                placeholder="Email"
                defaultValue={task.contactEmail ?? ''}
                onBlur={(e) => onContactFieldBlur('contactEmail', e.target.value)}
                className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
              />
            </div>
          </div>
        </Card>

        <Button
          variant="danger"
          className="w-full"
          onClick={() => setConfirmDeleteOpen(true)}
          disabled={deleteTask.isPending}
        >
          Delete task
        </Button>
      </aside>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete task"
        description={`Delete "${task.title}"? This can't be undone.`}
        confirmLabel="Delete"
        pending={deleteTask.isPending}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={async () => {
          await onDelete()
          setConfirmDeleteOpen(false)
        }}
      />
    </div>
  )
}
