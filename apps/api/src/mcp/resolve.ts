import { ApiErrors } from '@app/core-http'
import * as projectRepo from '../modules/project/project.repo'
import * as taskRepo from '../modules/task/task.repo'

// Name -> id resolution for MCP tool inputs — see docs/MCP.md > Name resolution.
// A model is told to call task_reference first and pass ids, but
// falls back to a name when it doesn't; this never guesses silently: exactly
// one case-insensitive exact match resolves, anything else throws a
// bad-request listing candidates so the model can self-correct in one turn.
// Pure and exported for unit testing.
export type NameCandidate = { id: string; label: string }

export function pickResolution(
  kind: string,
  name: string,
  exact: NameCandidate[],
  fuzzy: NameCandidate[],
): string {
  if (exact.length === 1) {
    // biome-ignore lint/style/noNonNullAssertion: length checked above
    return exact[0]!.id
  }
  if (exact.length > 1) {
    const candidates = exact.map((m) => `${m.label} (${m.id})`).join(', ')
    throw ApiErrors.badRequest(`Ambiguous ${kind} "${name}": ${candidates}. Pass the id instead.`)
  }
  if (fuzzy.length === 0) {
    throw ApiErrors.badRequest(
      `No ${kind} found matching "${name}". Call task_reference for the full list.`,
    )
  }
  const candidates = fuzzy
    .slice(0, 5)
    .map((m) => `${m.label} (${m.id})`)
    .join(', ')
  throw ApiErrors.badRequest(`No exact ${kind} match for "${name}". Closest: ${candidates}.`)
}

// Project is optional on a task (no project = inbox) — returns undefined
// rather than throwing when neither was given. Tries the short `key` first
// (e.g. "KLIN", exact/case-insensitive — the natural thing a model
// remembers from task_reference or a task's own "KLIN-12" id), then falls
// back to name resolution. An archived project's key still resolves by key
// (an explicit id-like reference shouldn't silently miss), but name search
// excludes archived projects — see project.repo.ts.
export async function resolveProjectId(input: {
  projectId?: string
  project?: string
}): Promise<string | undefined> {
  if (input.projectId) return input.projectId
  if (!input.project) return undefined

  const byKey = await projectRepo.findProjectByKey(input.project.toUpperCase())
  if (byKey) return byKey.id

  const [exact, fuzzy] = await Promise.all([
    projectRepo.findProjectsByExactName(input.project),
    projectRepo.findProjectsByNameContains(input.project),
  ])
  return pickResolution(
    'project',
    input.project,
    exact.map((p) => ({ id: p.id, label: `${p.key} — ${p.name}` })),
    fuzzy.map((p) => ({ id: p.id, label: `${p.key} — ${p.name}` })),
  )
}

// Assignee resolution by email — deliberately exact-match only, no fuzzy
// step. An email is either right or it isn't; "closest match" guessing at
// who a task belongs to is a worse failure mode than the model just calling
// task_reference for the member list and retrying.
export async function resolveAssigneeId(input: {
  assigneeId?: string
  assigneeEmail?: string
}): Promise<string | undefined> {
  if (input.assigneeId) return input.assigneeId
  if (!input.assigneeEmail) return undefined

  const user = await taskRepo.findUserByEmail(input.assigneeEmail)
  if (!user) {
    throw ApiErrors.badRequest(
      `No user found with email "${input.assigneeEmail}". Call task_reference for the list of assignable users.`,
    )
  }
  return user.id
}
