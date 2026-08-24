# Workflow: add a module

Adding a new domain module end to end — API, web, shared contract, policy.
Written for whoever is doing the work: a person, or a coding agent of any
kind. Nothing here is tool-specific.

> **Run `bun run new:module <name>` first.** It generates every file below
> and wires the mechanical parts (index re-exports, the matrix rows, the audit
> codes, the route mount), then prints what it deliberately left to you. This
> document is what the generated code should end up looking like, and the
> reasoning behind each rule — read it when the scaffolder's output needs
> judgment, or when you're changing a module rather than creating one.

Follow `task` and `project` under `apps/api/src/modules/` and
`apps/web/src/modules/` as the reference implementations — read `AGENTS.md` >
Module pattern and `docs/Domain.md` first if you haven't already.

## 1. Decide before generating, and ask if unclear

If the module's fields, PII columns, and role access aren't obvious from the
user's request, ask — don't guess a schema. You need at minimum: the field
list (with types), which fields (if any) are PII and their tier, and which
roles can create/read/update/delete it.

## 2. Shared contract — `packages/shared/src/schema/<module>.ts`

Zod schemas: the entity shape, `create<Module>Input`, `update<Module>Input`
(all fields optional), and a list-query schema if the module needs
filtering. Follow `task.ts`'s pattern — PII fields get a one-line comment
noting their tier. Do **not** use `.default()` on an input schema field if
the web client will ever omit it (see the comment in `task.ts`'s
`createTaskInput.priority` for why — it breaks the client's ability to omit
the field). Export everything from `packages/shared/src/schema/index.ts`.

## 3. DB schema — `apps/api/src/db/schema/<module>.ts`

One `pgTable` per file, `id` via `uuid().primaryKey().$defaultFn(newUuid)`
from `@app/shared`. Add indexes for any column you'll filter/join on. Export
from `apps/api/src/db/schema/index.ts`.

After the schema file exists, run `bun run db:generate --name
<contextual_snake_case_name>` — never hand-write the migration SQL (see
`AGENTS.md` > Database & schema).

## 4. Authorization — `apps/api/src/authz/matrix.ts`

Add the module's actions to `ActionCode` and a row to `PERMISSION_MATRIX`
for each. The `satisfies Record<ActionCode, Rule<RoleCode>>` will fail to
typecheck if you forget a row — that's intentional, don't work around it. If
an existing `ScopePredicate` (`global`, `role_only`, `owner_own`) covers the
access rule you need, reuse it; only add a new one (and teach
`scope-predicates.ts`'s `evaluateScope()` what it means) if none fit.

## 5. Audit actions — `packages/shared/src/schema/audit.ts`

Add `<module>.<verb>` entries to the `auditAction` enum for every
state-changing action the new service will emit, in this same commit (see
`AGENTS.md` > Audit trail — this is what
`createAuditRecorder<AuditAction>()` enforces at compile time).

## 6. API module — `apps/api/src/modules/<module>/`

Four files, following `task.repo.ts` / `task.service.ts` / `task.routes.ts` /
`task.service.test.ts`:

- `<module>.repo.ts` — pure Drizzle queries. Any PII column gets its own
  named method (`findByEmail`-style) — never an inline `db.select()` outside
  this file (the `pii-inline-db-select-in-*` Semgrep rules enforce this).
- `<module>.service.ts` — calls `can()`/`canList()` from `../../authz`
  before every action (`canList` for list endpoints — see the comment on
  `canList` in `apps/api/src/authz/can.ts` for why list and single-resource
  checks need different gates), then `repo`, then `recordAudit()` from
  `../../lib/audit` right after the write succeeds. Never call `recordAudit`
  from `repo` or `routes` (the `audit-emit-outside-service-layer` Semgrep
  rule enforces this).
- `<module>.routes.ts` — Hono + `zValidator` from `@hono/zod-validator`,
  delegates to `service`. Mount it in `apps/api/src/app.ts`.
- `<module>.service.test.ts` — unit tests for any pure logic in the service
  (a status machine, a derived-field calculation). If everything in the
  service touches the DB, it's fine to skip this file for now — real
  route+DB coverage belongs in `apps/api/test/integration` instead (see
  `docs/Harness.md`).

## 7. Web module — `apps/web/src/modules/<module>/`

- `<module>.queries.ts` — TanStack Query hooks via the typed client
  (`@/lib/api`). Follow `task.queries.ts`'s `getJson<T>()` pattern (assert
  the shared Zod type after a runtime `res.ok` check) rather than relying on
  Hono's RPC response-union narrowing — it doesn't narrow cleanly in
  practice; see the comment in `task.queries.ts` for why.
- `pages/<module>s-page.tsx` (list) and, if the module has a meaningful
  detail view, `pages/<module>-detail-page.tsx`.
- Wire routes into `apps/web/src/router/routes.tsx` and a nav link into
  `apps/web/src/components/app-shell.tsx`.

## 8. Verify before reporting done

Run **`bun run check`** from the repo root — typecheck, lint, unit tests, and
this repo's invariant rules in one command. Since you added a table, also run
`bun run test:integration:setup` (starts the local Postgres and migrates the
test database) followed by `bun run test:integration`.

Don't report the module as done until both pass. "It compiles" is not the
bar: the rules step is what catches a `db.select()` that leaked out of the
repo layer or a `recordAudit()` called from the wrong layer, and those are
silent until something checks for them.
