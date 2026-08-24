# App Starter

A Bun monorepo starter — Hono API + Vite/React web + Drizzle/Postgres + BetterAuth — built around a hardened core (RFC 7807 errors, an append-only audit trail, a declarative RBAC engine) and a harness that enforces its own conventions in CI rather than relying on review.

It ships with a working `task`/`project` module so the conventions have somewhere to be demonstrated rather than only described. That module is example code: keep it while you learn the shape, then delete it (see [Removing the example modules](#removing-the-example-modules)).

## Stack

- **Runtime:** Bun >=1.3
- **Backend:** Hono, Drizzle ORM, Postgres, BetterAuth
- **Frontend:** Vite, React 19, TanStack Router + Query, Tailwind v4
- **Shared:** Zod schemas in `packages/shared` (types via `z.infer`)
- **Tooling:** Biome (lint + format), Lefthook (pre-commit), TypeScript project references
- **Also wired:** an MCP server (`/mcp`) with OAuth discovery, Prometheus metrics at `/metrics`, and a single-process production build that serves the SPA from the API

## Start a new project

```bash
bun install
bun run setup                 # names the project, writes .env with a fresh BETTER_AUTH_SECRET
bun run db:up                 # starts local Postgres, creates the dev + test databases
bun run db:migrate
bun run dev:create-user -- you@example.com password123 "Your Name" admin
bun run dev                   # api on :3000, web on :5173 — sign in with the account above
```

`bun run setup` is interactive; `bun run setup "Acme Ops"` skips the prompts. It rewrites the few places the product name is baked in (root `package.json`, the web `<title>`, `APP_NAME`, the database names in `.env.example`, the README heading) and then writes `.env`. It targets fields rather than placeholder strings, so re-running it after a rename works.

What it deliberately does **not** do, because these are judgement calls:

- **Point git somewhere new** — `git remote add origin <your repo>`.
- **Replace the placeholder mark** — `apps/web/public/favicon.svg` and the inline `Logo` in `apps/web/src/components/app-shell.tsx`. They're a plain square-and-triangle so it's obvious they're unbranded.
- **Rebrand the palette** — the `@theme` block in `apps/web/src/index.css`. Every color the UI uses is a semantic token there; no component hard-codes a hex value, so swapping those variables re-themes the whole app. The comment above the block explains what role each token plays.

## Layout

```
apps/
  api/            # Hono server. Modules: <name>.{repo,service,routes,routes.test}.ts
  web/            # Vite + React SPA. Modules: <name>.queries.ts + pages/
packages/
  shared/         # Zod schemas + shared types — the cross-app contract
  core-http/      # Problem/errors, request logging, session, requireAuth()
  core-audit/     # recordAudit(), maskMetadata(), append-only audit_event table
  core-authz/     # decideAccess() — pure RBAC decision engine
  core-obs/       # logger, metrics, tracer (optional — see its README)
  core-storage/   # file storage adapter
scripts/
  setup.ts        # bun run setup — one-shot project bootstrap
  dev-db.ts       # bun run db:up — local Postgres + both databases
docs/
  Harness.md      # what's actually guarded (CI, Semgrep, tests) vs. aspirational
  Domain.md       # roles, PII tiers, audit taxonomy — a template, filled with the example
  Capabilities.md # what the app does today
  MCP.md          # the /mcp transport, its two auth paths, the tool registry
  workflows/      # procedures to follow exactly — add a module, review a diff
  plans/          # design rationale for the example module — goes with it
.claude/
  commands/, agents/       # thin pointers into docs/workflows/ — see Working with coding agents
```

`packages/core-*` are domain-neutral and must never import from `apps/*`. Everything app-specific — the RBAC matrix, the audit action taxonomy, the routes — lives in `apps/api/src` and `packages/shared`.

## Your first module

Read [`AGENTS.md`](AGENTS.md) first: it's the module pattern, PII rules, and audit-trail rules, and it's what AI coding agents in this repo are pointed at.

Then run the scaffolder, which generates the API module, the web module, the shared Zod contract, the DB schema, and wires the matrix rows, audit action codes, index re-exports, and route mount:

```bash
bun run new:module note
```

It prints what it deliberately left to you (the fields your entity actually needs, the role rules). [`docs/workflows/new-module.md`](docs/workflows/new-module.md) is the full walkthrough and the reasoning behind each rule — read it when the generated code needs judgment.

To do it by hand instead, copy `apps/api/src/modules/project/` — it's the smaller of the two examples and the better starting point. `task/` adds sub-tasks, attachments, comments, same-transaction counter allocation, and fractional-index ordering, which is more than most modules need.

Three things fail loudly if you skip them, which is the point:

- A new `ActionCode` without a row in `PERMISSION_MATRIX` doesn't typecheck (`apps/api/src/authz/matrix.ts` is `satisfies`-checked).
- A `recordAudit()` call with an action code that isn't in the `auditAction` enum doesn't typecheck.
- A `recordAudit()` outside a service layer, or a `db.update`/`db.delete` against `auditEvent`, fails `bun run rules` (and CI). See [`docs/Harness.md`](docs/Harness.md) for the full list of what's actually enforced.

## Working with coding agents

This starter is built to be driven by an LLM, and not to care which one.

**One source of truth.** [`AGENTS.md`](AGENTS.md) holds the rules. Every
per-tool file is a thin pointer to it, never a copy — copies drift, and two
sets of rules that disagree is worse than one set nobody reads:

| File | Read by |
|---|---|
| `AGENTS.md` | Codex, Cursor, Zed, Factory, Jules, and others that adopted the convention |
| `CLAUDE.md` | Claude Code |
| `.github/copilot-instructions.md` | GitHub Copilot |
| `GEMINI.md` | Gemini CLI |
| `.cursor/rules/agents.mdc` | Cursor |

Adding another tool means adding another pointer, not another rulebook.

**One command that means "done."** `bun run check` runs typecheck, lint, unit
tests, and this repo's own invariant rules. `AGENTS.md` names it as the
definition of done, so an agent has an unambiguous stopping condition instead
of a chain of commands it can run half of.

**Conventions the machine checks, not the reviewer.** A new action without a
matrix row won't typecheck. An unregistered audit code won't typecheck. A
`db.select()` in a service file fails `bun run rules`. This is what makes the
repo safe to hand to an agent: the rules push back immediately, in the loop,
rather than in review three days later. Each Semgrep rule's message says what
to do *instead* — written that way so a violation is self-correcting in one
turn. See [`docs/Harness.md`](docs/Harness.md).

**Workflows as plain documents.** [`docs/workflows/`](docs/workflows/) holds
the procedures worth following exactly — adding a module, reviewing a diff for
PII handling, checking audit-trail completeness. They're ordinary markdown any
agent or person can read; `.claude/commands/` and `.claude/agents/` just point
at them.

**Vendor-specific pieces, all optional.** `.claude/settings.json` (a
format-on-save hook) and the two `.github/workflows/claude*.yml` files are the
only Claude-tied things here. Deleting them costs you nothing else — no
guardrail depends on them.

## Everyday commands

```bash
bun run check                                       # typecheck + lint + test + repo invariant rules — the definition of done
bun run db:up                                       # start local Postgres, create both databases
bun run test:integration:setup                      # once (or after a schema change) — db:up + migrate the test database
bun run test:integration                            # route + DB tests — always against TEST_DATABASE_URL, never DATABASE_URL
bun run db:generate --name <contextual_snake_case>  # after changing apps/api/src/db/schema/*
bun run db:studio                                   # Drizzle Studio against DATABASE_URL
bun run new:module <name>                           # scaffold a module end to end
```

`bun run check` is deliberately one command rather than three: it's what
`AGENTS.md` points a coding agent at, and a gate that's easy to run partially
is a gate that gets run partially. Its last step (`bun run rules`) runs
`.semgrep.yml` — this repo's own invariant rules — and **skips with an
explanation if Semgrep isn't installed** rather than failing, since it's a
Python tool with no npm distribution. CI installs it properly, so the rules
gate every merge regardless.

`test:integration` targets `TEST_DATABASE_URL` — a separate database on the same local Postgres — and `apps/api/src/lib/db.ts` throws rather than falling back to `DATABASE_URL` when `NODE_ENV=test`. The integration suite seeds real rows and relies on unique names/emails per run rather than teardown, so pointing it at a shared or remote database would silently accumulate orphaned data.

The local Postgres publishes on **5433**, not 5432, so it can't collide with a Postgres you already run natively. `docker-compose.yml` sets no `container_name`, so several projects generated from this starter can run their databases side by side.

## Removing the example modules

When you no longer need `task`/`project`, delete them in this order. Typecheck is a reliable backstop — work through its errors after each group.

1. **Web** — `apps/web/src/modules/{task,project}/`, `apps/web/src/components/{task,project}/`, `apps/web/src/lib/{project-color,task-due}.ts`. Then drop the routes from `apps/web/src/router/routes.tsx` and the nav entries from `apps/web/src/components/app-shell.tsx` (and repoint the `/` and post-login redirects, which currently go to `/app/work/tasks`).
2. **MCP** — `apps/api/src/mcp/{task-reference,resolve}.ts` and their tests, plus the `registerTaskTools`/`registerProjectTools`/`registerTaskReferenceTools` calls in `apps/api/src/mcp/server.ts`. The rest of `apps/api/src/mcp/` (`tool-registry`, `auth`, `token-*`, `tool-result`, `date`) is generic infrastructure — keep it, and keep [`docs/MCP.md`](docs/MCP.md), which documents it.
3. **API** — `apps/api/src/modules/{task,project}/`, the `/task` and `/project` routes plus the `/files/*` handler in `apps/api/src/app.ts`, and `apps/api/test/integration/task-*.int.test.ts`. Keep `apps/api/src/modules/audit/` — the activity-feed endpoint is infrastructure, though its service resolves entities through each module's own read service, so it needs adjusting to whatever replaces `task`/`project`.
4. **Contracts** — `packages/shared/src/schema/{task,project,task-comment}.ts` and their exports from `schema/index.ts`. `order-key.ts` and `uuid.ts` are generic utilities; keep them.
5. **Schema** — `apps/api/src/db/schema/{task,project}.ts` and their exports from `index.ts`.
6. **Policy** — strip the `task.*`/`project.*` entries from `ActionCode` and `PERMISSION_MATRIX` (`apps/api/src/authz/matrix.ts`) and from `auditAction`/`auditEntityType` (`packages/shared/src/schema/audit.ts`).
7. **Migrations** — with no data to preserve, delete `apps/api/src/db/migrations/` entirely and regenerate: `bun run db:generate --name init`, then re-copy `packages/core-audit/sql/audit-event-immutable.sql` into a follow-up migration (drizzle-kit can't generate triggers — see that package's README).
8. **Docs** — `docs/plans/` is design history for the example module; delete it. Rewrite `docs/Domain.md` and `docs/Capabilities.md` against your own domain; both are structured as templates. Keep `docs/Harness.md` and `docs/MCP.md` — neither mentions the example except as illustration.

## Deploying

`bun run build` builds both apps; `bun run start` runs the API, which also serves the built web SPA — everything not under `/api`, `/mcp`, `/metrics`, or `/.well-known/` falls back to `apps/web/dist`. That's a single process, so a single Railway (or similar) service deploying the repo root works: `Dockerfile` + `railway.json` already do this (`build` → migrate → `start`, one service, `numReplicas: 1`, health check at `/api/health`). Nothing to configure beyond these env vars:

```
DATABASE_URL, BETTER_AUTH_SECRET, NODE_ENV=production
WEB_ORIGIN, BETTER_AUTH_URL             # both = the public URL the platform assigns, e.g. ${{RAILWAY_PUBLIC_DOMAIN}}
BETTER_AUTH_DISABLE_SIGNUP=true         # closes /api/auth/sign-up/email
VITE_APP_NAME                           # optional — overrides APP_NAME at build time
```

Leave `VITE_API_URL` unset for the build — same-origin deploys should use relative `/api/...` requests (see `apps/web/src/lib/api-base.ts`). The server binds to `PORT` if the platform sets one, else `API_PORT` (default 3000).
