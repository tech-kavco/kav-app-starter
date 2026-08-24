import type {
  CreateProjectInput,
  ListEnvelope,
  Project,
  ProjectSummary,
  UpdateProjectInput,
} from '@app/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

const projectsKey = ['projects'] as const
const projectKey = (id: string) => ['projects', 'detail', id] as const

async function getJson<T>(resOrPromise: Response | Promise<Response>): Promise<T> {
  const res = await resOrPromise
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.detail ?? body?.title ?? `Request failed (${res.status})`)
  }
  return res.json() as Promise<T>
}

export function useProjects(filter: { includeArchived?: boolean } = {}) {
  return useQuery({
    queryKey: [...projectsKey, filter],
    queryFn: async () => {
      const body = await getJson<ListEnvelope<ProjectSummary>>(
        api.project.$get({
          query: {
            includeArchived: filter.includeArchived ? 'true' : undefined,
          },
        }),
      )
      return body.items
    },
  })
}

export function useProject(id: string) {
  return useQuery({
    queryKey: projectKey(id),
    queryFn: () => getJson<Project>(api.project[':id'].$get({ param: { id } })),
    enabled: !!id,
  })
}

export function useCreateProject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateProjectInput) => getJson<Project>(api.project.$post({ json: input })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectsKey }),
  })
}

export function useUpdateProject(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: UpdateProjectInput) =>
      getJson<Project>(api.project[':id'].$patch({ param: { id }, json: input })),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: projectKey(id) })
      queryClient.invalidateQueries({ queryKey: projectsKey })
    },
  })
}

export function useArchiveProject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.project[':id'].$delete({ param: { id } })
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectsKey }),
  })
}
