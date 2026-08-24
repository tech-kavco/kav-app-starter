# Agent guidance

Canonical guidance for AI coding agents (Claude Code, Cursor, Copilot, etc.) working in this repo. Claude-Code-specific overrides live in [`CLAUDE.md`](CLAUDE.md).

This repo is generated from a starter. The rules below are the starter's, and are meant to outlive the example `task`/`project` module they're illustrated with — keep them as the project grows its own domain. See [`README.md`](README.md) for bootstrapping and for how to remove the example modules.

**This file is the single source of truth for agent guidance.** Per-tool files (`CLAUDE.md`, `.github/copilot-instructions.md`, `GEMINI.md`, `.cursor/rules/`) are thin pointers here, not copies. If you add guidance, add it here.

**Procedures** that are worth following step by step live in [`docs/workflows/`](docs/workflows/):

- [`new-module.md`](docs/workflows/new-module.md) — add a module end to end (start with `bun run new:module <name>`).
- [`pii-review.md`](docs/workflows/pii-review.md) — review a diff for PII handling.
- [`audit-trail-check.md`](docs/workflows/audit-trail-check.md) — review a diff for audit-trail completeness.

## Core packages vs. app code

`packages/core-*` are domain-neutral: HTTP/error contract, audit trail, authorization engine, observability, storage. They must never import from `apps/*` or know about app-specific entities. App-specific policy — the RBAC matrix, the audit action taxonomy, actual routes/modules — lives in `apps/api/src` and `packages/shared`.

- `packages/core-http` — Problem/RFC 7807 errors, request-id/logging/tracing middleware, session + `requireAuth()` guard.
- `packages/core-audit` — `recordAudit()`, `maskMetadata()`, the `audit_event` table + its append-only DB trigger.
- `packages/core-authz` — `decideAccess()`, a pure function over role/action/scope-predicate. The actual matrix (which role can do what) lives in `apps/api/src/authz/matrix.ts`, not in this package.
- `packages/core-obs` — logger, metrics, tracer. Optional: disable via env, see its README.
- `packages/core-storage` — file storage adapter (local disk by default).

## Module pattern

- API modules at `apps/api/src/modules/<module>/`: `<module>.{repo,service,routes,routes.test}.ts`.
  - `repo` = pure Drizzle queries. `service` = business logic, emits audit, throws `ApiErrors.*`. `routes` = Hono, Zod input, delegates to service. `routes.test` = unit tests for authorization / derived state.
  - `<module>.mcp.ts` (optional) registers MCP tools for that module — a third transport alongside `routes`, delegating to `service` the same way; it never imports `repo` or touches `db` directly (enforced by `.semgrep.yml`'s `no-db-access-in-mcp-tools`). See `apps/api/src/modules/task/task.mcp.ts` and `docs/MCP.md`.
- Web modules at `apps/web/src/modules/<module>/`: `<module>.queries.ts` (TanStack Query options + mutations) + `pages/`.
- Cross-app contracts: Zod schemas in `packages/shared/src/schema/<module>.ts`; types via `z.infer<...>`; re-export from `packages/shared/src/schema/index.ts`.
- Errors: services throw `ApiErrors.notFound(...)` etc. Routes don't construct `Problem` payloads directly — the central error handler does.
- Auth: don't bypass `requireAuth()` on protected routes.
- See `apps/api/src/modules/task/` and `apps/web/src/modules/task/` for a worked example that exercises every rule below — not a toy: it's a real Project/Task/Sub-task tracker (see `docs/plans/task-module.md`), which adds a same-transaction counter allocation, one level of self-referencing hierarchy, and a fractional-index ordering scheme to the base pattern. `apps/api/src/modules/project/` is the smaller of the two — read it first if `task/`'s extra layers (sub-tasks, attachments, comments) are more than you need as a starting point for `/new-module`.

## Database & schema

- Schema files at `apps/api/src/db/schema/<table>.ts` — one table per file; re-export from `index.ts`.
- Migrations via `drizzle-kit generate`. **Never hand-edit** generated SQL. Always pass `--name <contextual_snake_case_name>` — drizzle-kit's default is a random adjective-noun name with no bearing on the change. If a migration was already generated without `--name`, rename the `.sql` file and update the matching `tag` in `meta/_journal.json` (leave `meta/NNNN_snapshot.json` index-named) — re-run `drizzle-kit generate` afterward to confirm it reports "No schema changes".
- Reference data: string codes + Zod enum validators. Avoid native Postgres `ENUM` (adding a value should not require a migration). Use a `Ref*` table only when the category needs metadata (display label, ordering).
- Entities use neutral English names. Avoid reserved keywords (`Class`, `Interface`, etc.).

## PII access

Classify every column that can hold personal data as **Tier A** (directly identifying — email, phone, address) or **Tier B** (identifying only in combination with other fields). Any read/write touching a Tier A/B column **must go through a named `<module>.repo.ts` method** (`findByEmail`, `findByPhone`, …). No inline `db.select().where(...)` on PII columns in `*.service.ts`, `*.routes.ts`, or web layers — that breaks the future column-encryption boundary and makes PII access points ungreppable. Default to Tier A if unsure.

## Audit trail

Every **state-changing action** (create / edit / status transition / delete of a domain entity) **must emit exactly one audit event** via `recordAudit()` from [`packages/core-audit`](packages/core-audit). Call it **in the service layer**, right after the write succeeds — never in `repo` (pure queries) or `routes`. An action that changes state without an audit event is an incomplete feature, not a working one. Canonical example: `apps/api/src/modules/task/task.service.ts`.

- **Action code** — must be a member of the `auditAction` enum in [`packages/shared/src/schema/audit.ts`](packages/shared/src/schema/audit.ts) (taxonomy `<entity>.<verb>`, e.g. `task.status_change`). Add the new code there **in the same commit** that emits it. No native PG ENUM, so this never needs a migration.
- **Who / Where is automatic** — `actorUserId`, `clientIp`, `clientUserAgent`, `requestId` are captured per-request by the audit-context middleware (AsyncLocalStorage). Do **not** thread them through services by hand. Pass `actorRole` explicitly (the *effective* role the action was authorized under).
- **PII in `metadata` must be masked** — never store raw email / phone / password / token. `maskMetadata()` auto-masks recognized key substrings (`email`, `phone`, `password`, `token`, …); for keys it can't infer, pass them via `piiFields`. Default to masking if unsure.
- **Immutable, append-only** — `audit_event` rejects `UPDATE` / `DELETE` / `TRUNCATE` at the DB level (trigger + `REVOKE` from `PUBLIC`). **Never** add update/delete repo methods against it. To correct a wrong event, **append a compensating event** referencing the original via `metadata` — never mutate the original row.
- **Outside a request scope** (seed scripts, cron) there is no context — pass `actorType: 'system'` and any actor details explicitly.

## Authorization

`packages/core-authz`'s `decideAccess()` is the single gate. It checks, in order: (1) is the action public, (2) does the actor hold an admin/bypass role, (3) does any role the actor holds have a matrix entry whose scope predicate evaluates true. The matrix itself (`apps/api/src/authz/matrix.ts`) is a `satisfies`-checked object so a new action without a matrix row fails to typecheck — you cannot register an action and forget its access rule.

## Workflow

- Live work tracking lives in GitHub PRs / Issues.
- If your change adds or modifies a **state-changing action**, confirm it emits an audit event (see [Audit trail](#audit-trail)) and that its action code exists in the `auditAction` enum.
- Commits in English. Conventional prefix (`feat`, `fix`, `chore`, `docs`, `refactor`, `test`), e.g. `feat(api): add task status transitions`.
- **`bun run check` is the definition of done.** It runs typecheck, lint, unit tests, and this repo's own invariant rules (`.semgrep.yml`) — the same set CI gates on, in one command. Don't report work as finished until it passes. If your change touches `apps/api/src/db/schema/`, also run `bun run test:integration:setup && bun run test:integration`.
- **Automated guardrails.** Rules in this file that are machine-checkable are enforced by CI/tests, not left to manual review — see `.semgrep.yml`, `apps/api/test/integration/`, and [`docs/Harness.md`](docs/Harness.md) for what is actually guarded today. When you add a new greppable rule here, add its guardrail too.
