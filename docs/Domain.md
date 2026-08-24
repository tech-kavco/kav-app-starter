# Domain model

The long-lived conventions this starter enforces — roles, PII classification,
audit taxonomy — illustrated through the worked example it ships with: task
management (`task`/`project`, see
[`docs/plans/task-module.md`](plans/task-module.md)).

**This document is a template.** The structure (Roles → Authorization matrix
→ PII classification → Audit action taxonomy → domain rules) is what every
project built on this starter should keep; the `task`/`project` content
filling it is example data to replace. Update it in the same commit as the
code, the same way `AGENTS.md` asks for module changes — a matrix table that
has drifted from `matrix.ts` is worse than no table.

## Roles

Three roles, defined in [`packages/shared/src/schema/identity.ts`](../packages/shared/src/schema/identity.ts):

| Role | Meaning |
|---|---|
| `admin` | Bypasses the matrix entirely (see `apps/api/src/authz/matrix.ts`'s `BYPASS_ROLES`). |
| `member` | Shared visibility on tasks/projects (`role_only`) — sees and edits everything. Delete and comment edit/delete stay owner-only (`owner_own`). |
| `viewer` | Read-only, unscoped (can read everything a `role_only` read rule covers). |

Roles are granted via the `user_role` table (`apps/api/src/db/schema/user_role.ts`)
— a revocable grant (`revokedAt`), not a column on `users`, so history of who
held what role survives a revocation. There is no self-service role
assignment in this starter; grant one via `bun run dev:create-user -- <email>
<password> "<name>" <role>` (dev bootstrap) or a direct insert.

## Authorization matrix

`apps/api/src/authz/matrix.ts` is the single source of truth for "who can do
what" — see [`AGENTS.md` > Authorization](../AGENTS.md#authorization) for how
the engine (`packages/core-authz`) walks it. The full matrix:

| Action | admin | member | viewer |
|---|---|---|---|
| `task.create` | global (bypass) | `role_only` | — |
| `task.read` | global (bypass) | `role_only` | `role_only` |
| `task.update` | global (bypass) | `role_only` | — |
| `task.delete` | global (bypass) | `owner_own` | — |
| `task.status_change` | global (bypass) | `role_only` | — |
| `task.attachment.create` | global (bypass) | `role_only` | — |
| `task.comment.create` | global (bypass) | `role_only` | — |
| `task.comment.update` / `delete` | global (bypass) | `owner_own` | — |
| `project.create` / `update` / `archive` | global (bypass) | `role_only` | — |
| `project.read` | global (bypass) | `role_only` | `role_only` |
| `audit.read` | global (bypass) | `role_only` | `role_only` |

Visibility is shared — every `member` sees and edits every task and project
(`role_only`). `task.delete` and the comment mutations stay `owner_own` on
purpose: anyone can edit or close someone else's task, but only its
creator/author can destroy it — see
[`docs/plans/task-module.md`](plans/task-module.md) §2.9. `owner_own` is also
the only scope predicate this app still uses (`owner_or_assigned` existed in
an earlier revision of the task module and was removed along with shared
visibility — a predicate a matrix no longer references shouldn't stay in
`ScopePredicate` as a trap for the next reader).

`audit.read` (the activity-feed endpoint) is deliberately generic across
entity types, but its guard doesn't stop at the matrix row: the service
resolves the target entity through *that entity's own* read service first
(`task.service.getTask()`, `project.service.getProject()`), so `/audit` can
never become a side door around a resource's own read permission.

Adding an action: add it to `ActionCode` in `matrix.ts`, then add a row to
`PERMISSION_MATRIX` — the `satisfies Record<ActionCode, Rule<RoleCode>>`
assertion makes skipping the row a compile error, not a review miss. If the
predicate you need doesn't exist yet, add it to `ScopePredicate` and teach
`scope-predicates.ts`'s `evaluateScope()` what it means.

## PII classification

Two tiers (see [`AGENTS.md` > PII access](../AGENTS.md#pii-access)):

- **Tier A** — directly identifying (email, phone, address). Default if
  unsure.
- **Tier B** — identifying only in combination with other fields.

| Field | Table | Tier | Access |
|---|---|---|---|
| `task.contactName` / `contactPhone` / `contactEmail` | `task` | A | `task.repo.ts`'s `findTasksByContactEmail()`/`findTasksByContactPhone()` only |
| `task_comment.body` | `task_comment` | A (default — free text can carry anything) | `task-comment.repo.ts` only |

**Audit-metadata masking gap.** `core-audit`'s `maskMetadata()` auto-masks
any key whose name contains `email`/`phone` (proper email/phone masks) but
has no masker for a bare *name* — the `piiFields` fallback would run it
through phone-digit extraction and silently null it out. `contactName` and
`task_comment.body` are therefore left out of audit metadata entirely rather
than passed through a masker that doesn't fit — see `task.service.ts`'s
`createTask()` for the pattern ("omission over wrong masking").

When you add a PII column, classify it here in the same commit — this table
is the map a future column-encryption pass reads to know what it's
encrypting.

**MCP exposure.** `task_reference` deliberately draws the PII line
conservatively: it returns project and assignable-user reference data only
(`{id, name, email}` for members — `email` is how the task tools resolve an
assignee, not incidental exposure), no task-level contact fields, since
nothing in the reference-lookup path needs them. `task_get` — fetching one
task's full detail — is the one place the task MCP tools do return Tier A
data: that task's own `contactName`/`contactPhone`/`contactEmail`, the same
fields the REST route already returns, since a task's own contact info is
what "get this task" means. See
[`docs/MCP.md`](MCP.md) > Audit and PII.

**Blast radius.** Task/project data has no per-user scoping — every `member`
token reads and writes every task and project, matrix rows are all
`role_only`/`owner_own` (see Authorization matrix above), and
`ownerId`/`createdBy` are provenance only. Adding MCP tools for these modules
didn't narrow or widen that; it was already true of the REST API. See
[`docs/MCP.md`](MCP.md) > Audit and PII.

## Audit action taxonomy

`<entity>.<verb>`, registered in [`packages/shared/src/schema/audit.ts`](../packages/shared/src/schema/audit.ts)'s
`auditAction` enum. Currently registered:

| Action | Entity | Emitted from |
|---|---|---|
| `auth.login_succeeded` / `auth.login_failed` | `user` | `lib/auth-audit.ts` (better-auth hook) |
| `auth.password_changed` | `user` | `lib/auth-audit.ts`'s `buildPasswordChangeAuditInput()` (better-auth hook) |
| `task.create` / `update` / `delete` / `status_change` | `task` | `task.service.ts` |
| `task.attachment.create` | `task` | `task.service.ts` |
| `task.comment.create` / `update` / `delete` | `task` (the parent task's id, not the comment's — see `docs/plans/task-module.md` §2.7) | `task-comment.service.ts` |
| `project.create` / `update` / `status_change` / `archive` | `project` | `project.service.ts` |

Adding an action code without emitting it anywhere (or vice versa) is exactly
what `createAuditRecorder<AuditAction>(...)` in `apps/api/src/lib/audit.ts`
prevents at compile time — see `AGENTS.md` > Audit trail.

No new action codes for MCP writes — `task_create` etc. call the same
`task.service.ts` functions the REST routes do, so the same
`task.create`/`update` events fire either way. `clientUserAgent` (captured
automatically per request, see `AGENTS.md` > Audit trail) is the signal for
"was this entered via MCP" if that's ever needed — an MCP client's user agent
reads distinctly from a browser's.

## Task hierarchy, status, and ordering

**Status is free-transition.** `task.status`:
`backlog`/`todo`/`in_progress`/`done`/`canceled` — any transition is legal,
including reopening a `done` task, which is a normal operation, not an edge
case. There is deliberately no transition matrix (an earlier revision had
one; it made reopening impossible and was removed — see
[`docs/plans/task-module.md`](plans/task-module.md) §2.1). Grouping/sort
order for the list and board is decided once, as data
(`STATUS_ORDER` in `packages/shared/src/schema/task.ts`), and read from
there by both the API's `ORDER BY` (`task.repo.ts`) and the web's grouping —
never hand-copied.

**Sub-tasks are one level deep, checked from both directions**
(`task.service.ts`'s `assertSubtaskDepth()`, unit-tested): the proposed
parent must not itself have a parent, and the task being converted must not
already have children — otherwise it would gain a parent and children at
once, the two-level nesting the rule exists to forbid. A sub-task inherits
its parent's project and can't be moved independently of it
(`task.service.ts`'s `updateTask()` rejects a direct `projectId` change on a
task that has a `parentTaskId`); moving the parent cascades to every child,
each re-allocating a fresh number in the destination project
(`task.repo.ts`'s `reparentTask()` — numbers are never reused, and the old
one could already be taken in the destination).

**Manual ordering is a fractional index**, not an integer position —
`task.sortKey`, generated by `packages/shared/src/order-key.ts`'s
`generateKeyBetween()`. Dropping a card between two others computes a key
that string-sorts between its neighbours' keys, so reordering one row never
rewrites the rest of the column. The board's drag endpoint
(`PATCH /task/:id/move`) takes the new neighbours, not a key — the server
computes it, so correctness never depends on the dragging browser having a
fresh view of the column. If the move also changed the task's status, that's
a normal `task.status_change` audit event; a pure reorder within one column
emits none — it's a view preference, not a domain action, and auditing it
would bury real history under drag noise (`task.service.ts`'s `moveTask()`;
the "zero events" case is asserted explicitly in
`apps/api/test/integration/task-rbac-audit.int.test.ts` so the gap reads as
a documented decision, not a missed one).

**Human-readable identifiers** (`HOME-12`) come from `project.taskCounter`,
incremented inside the same DB transaction as the task insert
(`task.repo.ts`'s `createTaskWithNumber()`) — a row lock on the project, so
two concurrent creates in the same project can never receive the same
number; backed by a `unique(projectId, number)` index as a hard constraint.
A task with no project gets `number = null`.
