import type {
  AuditEvent,
  ChangeTaskStatusInput,
  CreateTaskCommentInput,
  CreateTaskInput,
  ListEnvelope,
  ListTaskQuery,
  MoveTaskInput,
  Task,
  TaskAttachment,
  TaskComment,
  UpdateTaskCommentInput,
  UpdateTaskInput,
} from '@app/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { apiOrigin } from '@/lib/api-base'

const tasksKey = (filter?: ListTaskQuery) => ['tasks', filter ?? {}] as const
const taskKey = (id: string) => ['tasks', 'detail', id] as const
const attachmentsKey = (taskId: string) => ['tasks', 'detail', taskId, 'attachments'] as const
const commentsKey = (taskId: string) => ['tasks', 'detail', taskId, 'comments'] as const
const activityKey = (taskId: string) => ['tasks', 'detail', taskId, 'activity'] as const

// Hono's RPC client types a validated route's response as a union of the
// success shape and the validator's own error shape, which doesn't narrow
// cleanly on `res.ok`/`res.status` in practice. Rather than fight that
// inference, assert the known shape (from packages/shared's Zod types, the
// same contract the route itself validates against) after a runtime check.
async function getJson<T>(resOrPromise: Response | Promise<Response>): Promise<T> {
  const res = await resOrPromise
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.detail ?? body?.title ?? `Request failed (${res.status})`)
  }
  return res.json() as Promise<T>
}

export function useTasks(filter: ListTaskQuery = {}) {
  return useQuery({
    queryKey: tasksKey(filter),
    queryFn: async () => {
      const body = await getJson<ListEnvelope<Task>>(
        api.task.$get({
          query: {
            status: filter.status,
            priority: filter.priority,
            size: filter.size,
            assigneeId: filter.assigneeId,
            projectId: filter.projectId,
            parentTaskId: filter.parentTaskId,
            includeSubtasks: filter.includeSubtasks ? 'true' : undefined,
            q: filter.q,
          },
        }),
      )
      return body.items
    },
  })
}

export function useTask(id: string) {
  return useQuery({
    queryKey: taskKey(id),
    queryFn: () => getJson<Task>(api.task[':id'].$get({ param: { id } })),
    enabled: !!id,
  })
}

export function useCreateTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateTaskInput) => getJson<Task>(api.task.$post({ json: input })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tasks'] }),
  })
}

export function useUpdateTask(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: UpdateTaskInput) =>
      getJson<Task>(api.task[':id'].$patch({ param: { id }, json: input })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKey(id) })
      queryClient.invalidateQueries({ queryKey: ['tasks'] })
    },
  })
}

export function useChangeTaskStatus(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ChangeTaskStatusInput) =>
      getJson<Task>(api.task[':id'].status.$post({ param: { id }, json: input })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKey(id) })
      queryClient.invalidateQueries({ queryKey: ['tasks'] })
    },
  })
}

// The board applies the reorder to its own local column state immediately
// (see task-board-page.tsx) — this mutation's job is just to persist it and
// let the eventual refetch confirm the server-computed sortKey. No
// onMutate/rollback dance here since the board isn't reading from the
// react-query cache mid-drag.
export function useMoveTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: MoveTaskInput }) =>
      getJson<Task>(api.task[':id'].move.$patch({ param: { id }, json: input })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tasks'] }),
  })
}

export function useDeleteTask() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.task[':id'].$delete({ param: { id } })
      if (!res.ok) {
        // A 204 response has no body to infer a type from, so Hono's RPC
        // client can't narrow .json() here — assert the known problem-detail
        // shape after the runtime .ok check instead.
        const body = (await res.json().catch(() => null)) as {
          detail?: string
          title?: string
        } | null
        throw new Error(body?.detail ?? body?.title ?? `Request failed (${res.status})`)
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tasks'] }),
  })
}

export function useAttachments(taskId: string) {
  return useQuery({
    queryKey: attachmentsKey(taskId),
    queryFn: async () => {
      const body = await getJson<ListEnvelope<TaskAttachment>>(
        api.task[':id'].attachments.$get({ param: { id: taskId } }),
      )
      return body.items
    },
    enabled: !!taskId,
  })
}

export function useUploadAttachment(taskId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    // Plain fetch rather than the typed RPC client: multipart/form-data with
    // a File isn't a good fit for Hono's zValidator-driven client type
    // inference (the route reads the body via c.req.parseBody() directly).
    mutationFn: async (file: File): Promise<TaskAttachment> => {
      const body = new FormData()
      body.set('file', file)
      const res = await fetch(`${apiOrigin}/api/task/${taskId}/attachments`, {
        method: 'POST',
        credentials: 'include',
        body,
      })
      if (!res.ok) {
        const problem = await res.json().catch(() => null)
        throw new Error(problem?.detail ?? problem?.title ?? `Request failed (${res.status})`)
      }
      return res.json()
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: attachmentsKey(taskId) }),
  })
}

export function useComments(taskId: string) {
  return useQuery({
    queryKey: commentsKey(taskId),
    queryFn: async () => {
      const body = await getJson<ListEnvelope<TaskComment>>(
        api.task[':id'].comments.$get({ param: { id: taskId } }),
      )
      return body.items
    },
    enabled: !!taskId,
  })
}

export function useCreateComment(taskId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateTaskCommentInput) =>
      getJson<TaskComment>(api.task[':id'].comments.$post({ param: { id: taskId }, json: input })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: commentsKey(taskId) })
      queryClient.invalidateQueries({ queryKey: activityKey(taskId) })
    },
  })
}

export function useUpdateComment(taskId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTaskCommentInput }) =>
      getJson<TaskComment>(api.task.comments[':id'].$patch({ param: { id }, json: input })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: commentsKey(taskId) }),
  })
}

export function useDeleteComment(taskId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.task.comments[':id'].$delete({ param: { id } })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          detail?: string
          title?: string
        } | null
        throw new Error(body?.detail ?? body?.title ?? `Request failed (${res.status})`)
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: commentsKey(taskId) })
      queryClient.invalidateQueries({ queryKey: activityKey(taskId) })
    },
  })
}

// Activity feed — reads packages/shared's audit_event trail via the
// read-only `audit` module, scoped to this task. Comment actions
// (task.comment.*) land in this same stream but are filtered out by the
// caller (see task-detail-page.tsx): the comment bodies render from
// useComments() above, and showing both would double every comment.
export function useTaskActivity(taskId: string) {
  return useQuery({
    queryKey: activityKey(taskId),
    queryFn: async () => {
      const body = await getJson<ListEnvelope<AuditEvent>>(
        api.audit.$get({ query: { entityType: 'task', entityId: taskId } }),
      )
      return body.items
    },
    enabled: !!taskId,
  })
}
