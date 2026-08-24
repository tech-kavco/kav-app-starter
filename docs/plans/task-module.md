# Implementation plan — task module

> **What this file is.** A design-rationale record for the starter's example
> `task`/`project` module — why each decision went the way it did, kept
> because the reasoning outlives the plan. It is **not** a living spec:
> `docs/Domain.md` and `docs/Capabilities.md` are, and they are what to
> update when the module changes.
>
> **It has drifted from the code in two places.** `project.clientId` (§2.3's
> Client → Project layer) and the `task_label` join table (§2.5) were planned
> here but are not in the shipped schema — check
> `apps/api/src/db/schema/` before trusting a detail. Everything else below
> matches what was built.
>
> **Code cites this file by section number** (`see §2.9`), so renumbering
> sections silently breaks those references. Append rather than renumber.
>
> **Delete this file with the example module** — see `README.md` >
> Removing the example modules.

Turning the example `task` vertical slice into a real Linear-style work
tracker: **Project › Task › Sub-task**, with a five-state status model, a
grouped list and a drag-and-drop board, per-task comments, and an activity
feed read from the audit log.

Design decisions taken before writing this plan:

| Decision | Choice |
|---|---|
| Visibility | Shared — every member sees every task (`role_only`) |
| Task identifier | Per-project counter — `HOME-12` |
| Sub-task depth | One level. A sub-task cannot have children |
| Phase 1 scope | List, board + drag, activity feed, comments — all four |

---

## 1. Assessment — what exists today

`apps/api/src/modules/task/` is not a product feature. Its own schema file
says so: *"Example vertical-slice entity … exercises pagination/filtering,
RBAC scope predicates, an audited status machine, a Tier A PII column, and
soft delete."* `AGENTS.md` points at it as the worked example for every rule
in the repo.

That is good news. The scaffolding this plan needs is already built and
already correct:

**Reusable as-is**

- `repo` / `service` / `routes` split, with `service` owning authorization and
  audit — the shape every new file below follows.
- `recordAudit()` in `apps/api/src/lib/audit.ts`, generically specialized on
  the shared `AuditAction` union. Emitting an unregistered action code fails
  to typecheck; no lint rule needed.
- `decideAccess()` + the `satisfies`-checked `PERMISSION_MATRIX` — a new
  action without a matrix row fails to typecheck.
- Soft delete (`deletedAt` + an `isNull` guard in every repo read), attachment
  upload through `core-storage`, and the Tier A PII pattern (`contactEmail`
  reachable only via a named repo method).
- On the web: `task.queries.ts`'s TanStack Query conventions, the `getJson`
  helper that works around Hono RPC's union response types, and URL-backed
  filter state via `validateSearch`.

**Gaps to fill**

| Gap | Consequence |
|---|---|
| No project, no client, no parent | The entire hierarchy |
| Status is `todo/in_progress/done/archived`, **forward-only** | A finished task can never be reopened |
| `archived` conflates "won't do" with "hide from view" | Canceled work is indistinguishable from tidied-up work |
| One label per task (`labelId` FK) | Labels are barely useful at one-per-task |
| Priority has no `urgent` and no `none` | Everything defaults to Medium, so nothing is prioritised |
| No manual ordering | A board cannot be reordered |
| `audit_event` is written but never read | No activity feed, and no API surface to build one on |
| No comments | Two people cannot discuss a task inside the app |
| `member` is scoped `owner_or_assigned` | You cannot see a teammate's tasks in a shared project |

**Deliberately not needed.** Cycles/sprints, story points, saved views,
real-time multiplayer sync, a command palette. These solve coordination
problems a small team does not have.

---

## 2. Design

### 2.1 Status — five states, free transitions

```ts
taskStatus = ['backlog', 'todo', 'in_progress', 'done', 'canceled']
```

`TASK_STATUS_TRANSITIONS` and `assertValidStatusTransition()` are **deleted**.
The current machine forbids `done → todo`, which makes reopening impossible —
a normal, frequent operation. Every transition becomes legal; the audit event
still records `fromStatus` / `toStatus`, so the history is not lost, only the
prohibition is.

`canceled` means *decided against*. Hiding a row from view stays the job of
`deletedAt`, which already exists. Keeping them separate is what lets the list
show a struck-through `HOME-9` instead of silently dropping it.

For grouping and sorting, statuses carry a fixed display order
(`STATUS_ORDER`) exported alongside the enum — the list, the board columns,
and the `ORDER BY` all read from that one array.

### 2.2 Priority — five levels, defaulting to none

```ts
taskPriority = ['none', 'low', 'medium', 'high', 'urgent']
```

Default changes from `medium` to `none`. This matters more than it looks: when
everything defaults to Medium, priority carries no signal. When the default is
None, the tasks someone actually triaged are the ones that stand out.

Sorting needs an explicit rank (`urgent` first, `none` last), not alphabetical
order — exported as `PRIORITY_RANK` from the shared schema and used by both
the API's `ORDER BY` and the web's client-side sorts.

### 2.3 Hierarchy

**Client → Project** — `project.clientId`, nullable. A null client is an
*internal* project (Website Refresh, Ops Admin), which is most of
them. The UI renders null as the word "Internal", never as an empty cell.

**Project → Task** — `task.projectId`, nullable. A null project is the inbox:
somewhere to capture a task before deciding where it belongs.

**Task → Sub-task** — `task.parentTaskId`, self-referencing, nullable, **max
one level**. The service rejects a parent that already has a parent. Rules:

- A sub-task **inherits its parent's project** and cannot be moved out of it.
  Moving the parent to another project moves its children.
- A sub-task gets its own number (`HOME-13` can be a child of `HOME-12`).
- **No status rollup.** Closing a parent does not close its children, and
  completing every child does not close the parent. The UI shows `2 / 3` and
  leaves the judgement to a person. Automatic cascades are how people stop
  trusting a status field.

Modelling sub-tasks as ordinary tasks (rather than a separate table) means
they get status, priority, assignee, labels and due date for free, and can be
promoted to top level by nulling one column.

Cost: every list query must be explicit about them. Default is top-level only
(`parentTaskId IS NULL`); sub-tasks appear nested on the detail page. Without
this, a 13-task list renders as 25 rows and stops being scannable.

**Client is not denormalised onto the task.** The detail panel shows it, but
reads it through the project. Storing `clientId` on both would create two
sources of truth that disagree the moment a task changes project.

### 2.4 Task identifiers — `HOME-12`

`project.key` (2–6 uppercase chars, unique) + `project.taskCounter` (int).
Allocation happens inside the same transaction as the insert:

```ts
await db.transaction(async (tx) => {
  const [p] = await tx
    .update(project)
    .set({ taskCounter: sql`${project.taskCounter} + 1` })
    .where(eq(project.id, projectId))
    .returning({ n: project.taskCounter })
  if (!p) throw ApiErrors.notFound('Project')
  return tx.insert(task).values({ ...values, projectId, number: p.n }).returning()
})
```

`UPDATE … RETURNING` takes a row lock on the project, so two concurrent
creates cannot receive the same number. A `unique(projectId, number)` index
backs it up as a hard constraint rather than a hope.

Tasks with no project get `number = null` and are referenced by title alone.
Numbers are **never reused** — deleting `HOME-12` does not free the number,
because the audit log and any comment referencing it must stay resolvable.

### 2.5 Labels — many-to-many

`task.labelId` is replaced by a `task_label` join table with a composite
primary key. The existing `label` table (name + colour) is unchanged.
Migration backfills every non-null `labelId` into the join table before the
column is dropped.

### 2.6 Manual ordering — fractional index

`task.sortKey`, a short base-62 string. To drop a card between two others,
generate a key that sorts between its neighbours' keys — no rewrite of the
rest of the column, no integer gap juggling.

The move endpoint takes **neighbours, not a key**:

```
PATCH /task/:id/move   { status?, prevTaskId?, nextTaskId? }
```

The server reads the neighbours' keys and computes the midpoint. Letting the
client send a computed key would make correctness depend on the browser having
a fresh view of the column, which during a drag it does not.

**Audit policy for moves.** If `status` changes, emit `task.status_change` as
usual. A pure reorder within one column emits **nothing**. This is a
deliberate reading of the "every state-changing action emits exactly one audit
event" rule in `AGENTS.md`: reordering is a view preference with no domain
meaning, and auditing it would bury the real history under drag noise. The
reasoning goes in a comment at the emit site, so the next reader sees a
decision rather than an omission.

### 2.7 Comments and the activity feed

`task_comment` — `taskId`, `authorId`, `body`, timestamps, `deletedAt`. Free
text can contain personal data, so per `AGENTS.md`'s "default to Tier A if
unsure" it is read and written only through `task-comment.repo.ts` — which is
the pattern anyway.

The **activity feed** is the interesting half: it needs something the repo has
never had, an API that *reads* `audit_event`. A thin `audit` module provides
one endpoint:

```
GET /audit?entityType=task&entityId=<uuid>
```

Two guards on it:

1. `audit.read` must be granted (matrix).
2. The service resolves the target entity through its owning service first —
   for a task, `task.service.getTask()` — so the audit endpoint can never
   become a way to read the history of something you cannot read.

Comment writes still emit audit events (`task.comment.create` / `.update` /
`.delete`) for accountability, but the **feed filters those actions out of the
audit stream** — the comments themselves are rendered from `task_comment`, and
showing both would double every comment.

Feed and comments merge client-side into one time-ordered timeline.

### 2.8 Contact fields — keep them, and grow them

`contactEmail` began as a prop to demonstrate Tier A PII. For a work tracker
it turns out to be genuinely useful: a task about an external vendor wants
that vendor's contact attached to it. So it stays and becomes three columns —
`contactName`, `contactEmail`, `contactPhone` — all Tier A, reachable only
through `task.repo.ts`, all masked in audit metadata via `piiFields`.

One change earns a real feature and keeps the repo's only live Tier A example
alive.

### 2.9 Authorization

Visibility becomes shared: every member sees every task.

```ts
'task.create'         { member: 'role_only' }
'task.read'           { member: 'role_only', viewer: 'role_only' }
'task.update'         { member: 'role_only' }
'task.status_change'  { member: 'role_only' }
'task.delete'         { member: 'owner_own' }      // ← deliberate
'task.attachment.create' { member: 'role_only' }
'task.comment.create' { member: 'role_only' }
'task.comment.update' { member: 'owner_own' }      // ← deliberate
'task.comment.delete' { member: 'owner_own' }
'project.create'      { member: 'role_only' }
'project.read'        { member: 'role_only', viewer: 'role_only' }
'project.update'      { member: 'role_only' }
'project.archive'     { member: 'role_only' }
'client.create'       { member: 'role_only' }
'client.read'         { member: 'role_only', viewer: 'role_only' }
'client.update'       { member: 'role_only' }
'client.archive'      { member: 'role_only' }
'audit.read'          { member: 'role_only', viewer: 'role_only' }
```

`task.delete` and `task.comment.*` stay at `owner_own` on purpose: anyone can
edit and close anyone's task, but only the author destroys their own. It is
also the only thing keeping the `owner_own` predicate in
`scope-predicates.ts` from becoming dead code that `AGENTS.md` still
advertises.

`owner_or_assigned` **does** become unused. Delete the predicate, its
`ScopePredicate` member, and its branch in `evaluateScope()` — a documented
predicate no caller uses is worse than no predicate.

### 2.10 Data migration of the existing rows

| Old | New |
|---|---|
| `status = 'archived'` | `status = 'canceled'` |
| `status` others | unchanged |
| `priority` (`low`/`medium`/`high`) | unchanged; column default becomes `'none'` |
| `labelId` | row inserted into `task_label`, then column dropped |
| `contactEmail` | unchanged; `contactName` / `contactPhone` added as null |
| everything else | `projectId`, `parentTaskId`, `number` all null — existing tasks land in the inbox |

`sortKey` is backfilled in `updatedAt` order so the first board render is not
arbitrary.

---

## 3. Implementation

### 3.1 Shared contract

**`packages/shared/src/schema/client.ts`** *(new)*
`clientSchema`, `createClientInput`, `updateClientInput`, `listClientQuery`.
Contact fields are Tier A; the Zod schema is where their optionality is
pinned.

**`packages/shared/src/schema/project.ts`** *(new)*
`projectStatus = ['planned','active','paused','completed','canceled']`,
`projectSchema`, `createProjectInput` (with `key` validated as
`/^[A-Z][A-Z0-9]{1,5}$/`), `updateProjectInput`, `listProjectQuery`,
`projectSummarySchema` (adds `openTaskCount`, `doneTaskCount`, `progress`).

**`packages/shared/src/schema/task.ts`** *(rewrite)*
New `taskStatus` / `taskPriority` enums plus `STATUS_ORDER` and
`PRIORITY_RANK`. Delete `TASK_STATUS_TRANSITIONS`. Add to `taskSchema`:
`projectId`, `parentTaskId`, `number`, `sortKey`, `labelIds: string[]`,
`contactName`, `contactPhone`. Add `moveTaskInput`
(`{ status?, prevTaskId?, nextTaskId? }`) and extend `listTaskQuery` with
`projectId`, `clientId`, `priority`, `parentTaskId`, `includeSubtasks`.

Keep the existing comment explaining why `.default()` is avoided on input
schemas — that trap has not gone away.

**`packages/shared/src/schema/task-comment.ts`** *(new)* — comment schema and
inputs.

**`packages/shared/src/schema/audit.ts`** *(edit)* — add to `auditAction`:
`task.move`, `task.comment.create`, `task.comment.update`,
`task.comment.delete`, `project.create`, `project.update`,
`project.status_change`, `project.archive`, `client.create`, `client.update`,
`client.archive`. Add to `auditEntityType`: `project`, `client`.

**`packages/shared/src/order-key.ts`** *(new)* + `order-key.test.ts` — sits
next to `uuid.ts`, exported from `src/index.ts`.

```ts
generateKeyBetween(a: string | null, b: string | null): string
```

Base-62, `null` meaning "no neighbour on that side". Tests must cover:
repeated insertion at the head, at the tail, and repeatedly into the same gap
(the case that grows key length and the one most likely to be wrong).

**`packages/shared/src/schema/index.ts`** — re-export the three new files.

**`packages/shared/src/schema/task.test.ts`** — the transition-matrix suite is
deleted with the matrix. Replace it with tests for `STATUS_ORDER` /
`PRIORITY_RANK` completeness (every enum member ranked exactly once) and keep
the existing `createTaskInput` cases.

### 3.2 Database schema

**`apps/api/src/db/schema/client.ts`** *(new)*

```
id, name (unique), code, color,
contactName, contactEmail, contactPhone,   ← Tier A
notes, createdAt, updatedAt, archivedAt
```

**`apps/api/src/db/schema/project.ts`** *(new)*

```
id, key (unique), name, description, status, clientId → client (restrict),
leadId → users (set null), color, targetDate, taskCounter (int, default 0),
createdAt, updatedAt, archivedAt
```

`onDelete: 'restrict'` on `clientId` because clients would be archived, never
deleted. (Not shipped — see the note at the top of this file.)

**`apps/api/src/db/schema/task.ts`** *(edit)*

```
+ projectId    → project (set null)
+ parentTaskId → task    (set null)
+ number       int
+ sortKey      text, notNull
+ contactName, contactPhone   ← Tier A
- labelId
~ priority default 'none'
indexes: (projectId, status), (parentTaskId), unique(projectId, number),
         (sortKey)
```

Plus `taskLabel` (composite PK `taskId, labelId`) and `taskComment` in the
same file — they are parts of the task aggregate, not standalone entities.

**`apps/api/src/db/schema/index.ts`** — re-export `client` and `project`.

**Migrations** (`apps/api/src/db/migrations/`, next free number is `0007`).
Generated only via `drizzle-kit generate --name …`, never hand-edited:

1. `0007_add_client_and_project` — the two new tables.
2. `0008_task_hierarchy_and_labels` — new task columns, `task_label`,
   `task_comment`.
3. `0009_backfill_task_status_and_labels` — the data moves from §2.10. This
   one is data-only; write it as a script under `apps/api/src/scripts/` if
   drizzle-kit will not express it, and say so in the file header.
4. `0010_drop_task_label_id` — dropping the old column, **after** the backfill
   is verified.

Splitting 3 and 4 is the point: a backfill and a destructive drop in one
migration cannot be verified between the two halves.

### 3.3 API — `client` module

`apps/api/src/modules/client/client.{repo,service,routes,routes.test}.ts`.
The minimal module shape. Notable only for two things: every contact-column
read goes through a named repo method, and `archiveClient()` refuses when
the client still has non-archived projects — with an error naming the
count, not a bare 409.

**(Historical note: the `client` and `label` modules described in this
section, and the `task_label` table in §3.2, were removed from this starter
in a later pass to leave `task`/`project` as the single worked example — see
`docs/Domain.md` and `docs/Capabilities.md` for the current, accurate
design. The rest of this document — sub-task nesting, status/ordering,
audit taxonomy for `task`/`project` — is still current.)

### 3.4 API — `project` module

`apps/api/src/modules/project/project.{repo,service,routes,routes.test}.ts`.

- `listProjects()` returns the summary shape: the row joined to counts of
  open and done tasks. `progress = done / (total − canceled)` — canceled work
  leaves the denominator, otherwise abandoning a task *lowers* the percentage.
- `allocateTaskNumber(tx, projectId)` lives here but is called from the task
  service inside its transaction.
- `archiveProject()` sets `archivedAt`; tasks are untouched and keep pointing
  at it.

### 3.5 API — `task` module *(rewrite)*

`task.repo.ts`

- `listTasks(filter)` — adds `projectId`, `clientId` (joined through project),
  `priority`, and `parentTaskId IS NULL` unless `includeSubtasks`. Orders by
  `sortKey`. Returns label ids per task via one grouped join, not N+1.
- `createTaskWithNumber(input)` — the transaction from §2.4.
- `findSiblingKeys(status, projectId, prevId, nextId)` — the two neighbour
  keys the move endpoint needs.
- `setTaskLabels(taskId, labelIds)` — delete-then-insert inside a transaction.
- Keep `findTasksByContactEmail`; add `findTasksByContactPhone`. Both are the
  Tier A boundary.

`task.service.ts`

- Delete `assertValidStatusTransition` and its test file.
- `assertSubtaskDepth(parentId)` — throws `ApiErrors.conflict` when the
  proposed parent already has a parent. Pure and exported, so it is unit
  testable; this replaces the deleted status-machine test as the module's
  cheap-to-test invariant.
- `createTask` — resolves the project (inheriting it from the parent when
  `parentTaskId` is set), allocates the number, generates the initial
  `sortKey`, writes labels, emits `task.create` with `piiFields: ['contactEmail','contactPhone','contactName']`.
- `moveTask` — the §2.6 logic, including the "no audit for pure reorder" rule
  and its comment.
- Every `can()` call keeps its existing shape; only the matrix rows change.

`task-comment` lives in the same module directory
(`task-comment.{repo,service,routes}.ts`) rather than its own module — it has
no independent existence.

`task.routes.ts` — existing routes plus `PATCH /:id/move`,
`GET|POST /:id/comments`, `PATCH|DELETE /comments/:commentId`.

### 3.6 API — `audit` module *(new, read-only)*

`apps/api/src/modules/audit/audit.{repo,service,routes,routes.test}.ts`.
One endpoint, `GET /audit`, with the double guard from §2.7. **No write
methods, ever** — `audit_event` is append-only at the database level and the
module must not suggest otherwise. Say so in a header comment; the semgrep
rule `audit-event-immutable` enforces it, but the comment explains it.

### 3.7 Authorization and mounting

- `apps/api/src/authz/matrix.ts` — the action codes and rows from §2.9.
- `apps/api/src/authz/scope-predicates.ts` — remove `owner_or_assigned`.
- `apps/api/src/app.ts:83` — mount `/client`, `/project`, `/audit` beside the
  existing `/task`.

### 3.8 Web

**`apps/web/src/modules/{client,project}/`** — `*.queries.ts` + `pages/`,
following `task.queries.ts` exactly (including its `getJson` helper and the
comment explaining why it exists).

**`apps/web/src/modules/task/`**

- `task.queries.ts` — add `useMoveTask` (with optimistic update: a drag that
  waits for a round-trip feels broken), `useComments`, `useCreateComment`,
  `useActivity`.
- `pages/tasks-page.tsx` — rewritten as list-grouped-by-status with the filter
  toolbar; all filter state in the URL via `validateSearch`.
- `pages/task-board-page.tsx` *(new)* — same data, same filters, column
  layout, drag-and-drop.
- `pages/task-detail-page.tsx` — sub-task section, properties panel, merged
  activity + comment timeline.

**Shared components** — `components/task/` for `StatusIcon`, `PriorityIcon`,
`TaskRow`, `TaskCard`, `LabelChip`, `AssigneeAvatar`, `DueDate`. The list, the
board and the project page all render the same task; three divergent
implementations is the failure mode to avoid.

**`apps/web/src/router/routes.tsx`** — replace the stale
`TASK_STATUS_VALUES` array (it still lists `archived`), and add
`/app/projects`, `/app/projects/$id`, `/app/clients`,
`/app/tasks?view=board`.

**`apps/web/src/components/app-shell.tsx`** — the nav group `Tasks` becomes
`Work`: Tasks · Projects · Clients · Labels. Once Projects and Clients exist,
"Tasks" no longer describes what the group contains.

### 3.9 Docs

- `AGENTS.md` — the "worked example" pointer still stands, but the sentence
  describing what `task` demonstrates needs rewriting: the status machine is
  gone, `owner_or_assigned` is gone, and a join table and a transaction are
  new. A real module that is correct is a better example than a toy one.
- `docs/Domain.md` and `docs/Capabilities.md` — add the entities and the
  feature. These are the living docs; this plan is not.

---

## 4. Sequencing

Four steps. Each ends somewhere it is safe to stop.

**T1 — contract, schema, API.** §3.1–3.7. Migrations run, backfill verified,
`bun run typecheck && bun test` green.
*Ends at:* a complete API with no UI for most of it. The old task page still
loads.

**T2 — web core.** Client and project pages, the grouped list, the detail page
with sub-tasks, the nav change. §3.8 minus the board and the timeline.
*Ends at:* **usable daily.** If the remaining two steps never happen, nothing
is left half-built.

**T3 — board and drag.** `order-key.ts` wired end to end, the move endpoint,
the board page, the list/board toggle.

**T4 — comments and activity.** The `audit` module, `task_comment`, the merged
timeline.

T3 and T4 are independent of each other and can swap order.

---

## 5. Verification

Per step, before moving on:

```bash
bun run typecheck && bun test
bun run db:migrate
```

Specific things that will be wrong if untested:

- **Number allocation under concurrency.** Fire ~50 parallel creates against
  one project; assert 50 distinct sequential numbers and no unique-constraint
  error. This is the only genuinely concurrent code in the plan.
- **Fractional keys.** Insert repeatedly into the same gap ~100 times; assert
  ordering holds and key length grows sub-linearly.
- **Sub-task depth.** A three-level attempt returns 409, not a silently
  accepted grandchild.
- **Backfill.** Row counts before and after `0009` match; every previously
  non-null `labelId` has exactly one `task_label` row; no task ends up with
  `status = 'archived'`.
- **Audit coverage.** Create, update, status change, move-with-status-change,
  delete, and all three comment actions each produce exactly one event. A pure
  reorder produces zero — assert that explicitly, so the intentional gap is
  documented by a test rather than looking like a bug.
- **Authorization.** A `member` who owns nothing can read and update another
  member's task, and **cannot** delete it. Add to `task.routes.test.ts`.

---

## 6. Before starting

Two open questions. Neither blocks T1, but both are cheaper to answer now than
after the tables exist.

**Recurring tasks.** "Pay the electricity bill" monthly, "service the AC"
every six months. Linear has no such concept, so there is nothing to copy.
This plan does **not** include it, and is shaped so it can be added later
without touching `task`: a `task_recurrence` table holding a template plus a
schedule, and a job that materialises the next instance on completion. If that
is the intended design, nothing here needs to change. If recurrence should
instead be a flag on the task row, say so before `0008` ships.

**Mobile.** The mockup is desktop-width. A board does not survive a phone
screen; the grouped list does. Assume for now that mobile gets the list and
the detail page only.

---

## 7. Deliberately out of scope

Cycles and sprints, estimates and velocity, saved/shared views, task
templates, dependencies between tasks ("blocked by"), real-time sync,
notifications and email digests, a command palette, time tracking, and any
client-facing portal. Client remains an internal attribute of a project — per
the decision behind this plan, there is no client-based view anywhere.
