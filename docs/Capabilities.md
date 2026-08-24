# Capabilities

What this starter does today, out of the box. Update this in the same commit
that adds or changes a user-facing capability — see `AGENTS.md` > Workflow.

**Auth**, **MCP server**, and **Cross-cutting** below describe the starter's
own infrastructure and stay true whatever you build. **Task management** is
the worked example — rewrite that section against your own domain, or delete
it when you remove the example modules (see `README.md` > Removing the
example modules).

## Auth

- Email/password sign-up and sign-in (better-auth), session cookie, sign-out.
- Rate-limited sign-in against brute force (disabled only under
  `NODE_ENV=test`, for the integration suite).
- No role assignment UI — grant a role via `bun run dev:create-user -- <email>
  <password> "<name>" <role>` or a direct `user_role` insert.

## Task management

Linear-style work tracking — Project › Task › Sub-task. Full design:
[`docs/plans/task-module.md`](plans/task-module.md).

- **Tasks** — create, read, update, soft-delete. Five-state status
  (`backlog`/`todo`/`in_progress`/`done`/`canceled`) with **free
  transitions** — reopening a done task is a normal operation, so there is
  no transition matrix to satisfy. Priority (`none`→`urgent`, defaulting to
  `none` so triaged work stands out). T-shirt size estimate
  (`xs`/`s`/`m`/`l`/`xl`/`2xl`) — nullable, no default; unlike priority there
  is no "unset" member of the enum, a task is simply unsized until given
  one. A nullable `dueAt`, and three Tier A contact fields (name/phone/email —
  present mainly to give the PII rules in `AGENTS.md` something real to
  govern).
- **Sub-tasks** — one level of nesting (`parentTaskId`), enforced from both
  directions: a sub-task can't itself have sub-tasks, and a task with
  existing children can't become someone else's sub-task. A sub-task
  inherits its parent's project and can't be moved independently — move the
  parent to move both.
- **Projects** — a `key` (e.g. `HOME`) plus a per-project counter gives every
  task a human-readable identifier (`HOME-12`), allocated inside the same
  DB transaction as the insert so concurrent creates never collide. List
  view shows live progress (done ÷ (done + open), canceled tasks excluded
  from the denominator) computed across the project's tasks including
  sub-tasks.
- **Board + drag-and-drop** — the same filtered task set as the list, laid
  out as draggable status columns (`@dnd-kit`). Manual ordering is a
  fractional index (`sortKey`, `packages/shared/src/order-key.ts`) so
  reordering one card never rewrites the rest of the column. Dropping into a
  different column persists a `task.status_change` audit event; a pure
  reorder within a column persists the new `sortKey` but emits none — see
  `docs/Domain.md` > Audit action taxonomy.
- **Comments** — free text on a task, owner-only edit/delete. Visible to
  every member (shared visibility, see the authorization matrix).
- **Activity feed** — a task's own history, read live from the audit trail
  (no separate activity table) via `GET /audit?entityType=task&entityId=…`,
  which resolves the entity through its owning service first so it can never
  become a side door around a task's own read permission. Comment audit rows
  are filtered from the rendered feed — the comment itself, not the audit
  row, is what's shown, so nothing appears twice.
- One file attachment per upload, downloaded through an authenticated,
  object-level-authorized route (not a public URL).
- **Shared visibility** — every `member` sees and can edit every task
  (`role_only`). `task.delete` and comment edit/delete stay owner-only —
  anyone can close someone else's task, but only its creator/author can
  destroy it.

## MCP server

A [Model Context Protocol](https://modelcontextprotocol.io) server at
`POST /mcp`, so an MCP client (Claude Code, etc.) can drive the app
conversationally. The transport, auth, and tool registry are generic; the
task/project tools listed below are the example. Full design:
[`docs/MCP.md`](MCP.md).

- **Auth** — two ways in:
  - **Interactive (recommended)** — OAuth 2.1 with dynamic client
    registration and PKCE (better-auth's `mcp` plugin). Just add the server
    with no token:
    ```
    claude mcp add --transport http my-app http://localhost:3000/mcp
    ```
    Claude Code opens a browser tab; sign in with your account, approve, and
    it's connected. Same flow works for a claude.ai custom connector.
  - **Scripted / headless** — a long-lived bearer token, for CI or anywhere
    an interactive browser consent isn't possible. Issue one for an existing
    user (grant them a role first via `dev:create-user` if they don't have
    one):
    ```
    bun run mcp:create-token -- <email> "<token name>"
    ```
    The raw token is printed once and never stored — only its hash.
    Configure your client with `Authorization: Bearer <token>`:
    ```
    claude mcp add --transport http my-app http://localhost:3000/mcp \
      --header "Authorization: Bearer <token>"
    ```
  Both paths land on the same authorization matrix and audit trail — an MCP
  session inherits whatever role the underlying user account holds, however
  it authenticated.
- **Task/project tools** — `task_reference` (projects with live progress,
  assignable users, and the status/priority/size vocabulary — call this
  first), `task_search` (filterable by size, among other fields), `task_get`
  (one task with its sub-tasks and comments), `task_create` (+ `dryRun`),
  `task_update` (any field, including status — reopening a done task is
  normal), `task_delete` (soft-delete, creator-only), `task_comment`,
  `project_create` (+ `dryRun`), `project_update` (archive via
  `archived: true` — no unarchive tool, use the web app).
  - Project/assignee fields accept an id (from `task_reference`) or, as a
    fallback, a project key/name or assignee email — resolved server-side,
    erroring with candidates if ambiguous or not found.
  - No `idempotencyKey` on `task_create`/`project_create` — a duplicate task
    or project is low-stakes and easy to spot/delete, so the extra column
    and plumbing wasn't worth it. Revisit this if a future module has
    writes where a duplicate is expensive to undo (money moved, an email
    sent, ...).
- Every tool goes through the same service layer as the REST API — no MCP
  tool touches the database or a repo function directly (enforced by
  `.semgrep.yml`'s `no-db-access-in-mcp-tools` rule).

## Cross-cutting

- Every state-changing action (task/project/comment create/update/delete,
  status change, attachment upload, login, password change) emits exactly
  one immutable audit event — see `docs/Domain.md` > Audit action taxonomy.
  One deliberate exception: a pure drag-and-drop reorder on the task board
  (no status change) emits none — see `docs/Domain.md` > Status and
  ordering.
- `/metrics` (Prometheus) and structured JSON logs by default; distributed
  tracing available behind `OTEL_ENABLED=true` (off by default — no
  collector assumed).

## Not included

- Password reset / email verification flows (better-auth supports both;
  wiring transactional email is left to the app).
- Web UI component library (buttons/tables/forms are hand-styled Tailwind —
  see `AGENTS.md` for why a shadcn-style kit wasn't ported wholesale).
- Multi-tenancy, pagination cursors (list endpoints return everything the
  actor can see — fine at this scale, revisit before it isn't).
- Any domain beyond task/project tracking — deliberately one worked example
  and no more, so there's less to delete than to learn from.
  `docs/plans/task-module.md` is the reference for the module pattern; build
  your own the same way, or run `/new-module`.
