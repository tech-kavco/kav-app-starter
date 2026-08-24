# Harness

"Harness" here means every layer of automation that keeps the rules in
`AGENTS.md` true without relying on someone remembering to check: CI, git
hooks, test runners, static analysis, and local agent tooling. Note this is
the *restraint* sense of the word, not "test harness" — the test suites below
are one part of it, not the whole. This doc tracks what's actually wired up,
not what's aspirational — update it in the same commit that adds or removes a
guardrail.

**Principle:** a rule in `AGENTS.md` that's mechanically checkable should
become a deterministic guardrail (CI gate or test), not stay review-only.
Deterministic checks (Semgrep, tests, `satisfies`) are more reliable than
model review for anything with a clear yes/no answer — save review for
judgment calls.

## Posture

Status: ✅ wired · 🟡 partial · ⬜ not yet.

### CI (`.github/workflows/ci.yml`)

| Guardrail | Status | Detail |
|---|---|---|
| **Typecheck / lint / test / build** (`quality`) | ✅ | Runs on every PR to `main`. |
| **Coverage** (`quality`) | 🟡 | Reported (`bun test --coverage`), not gated — current numbers are skewed by DB-touching code the unit run can't reach; a threshold now would be arbitrary. Revisit once the integration suite's own coverage view is folded in. |
| **Migration drift** (`migration-drift`) | ✅ | `drizzle-kit generate` (offline — no live DB needed) must report no new files; fails the PR otherwise. Enforces "never hand-edit generated SQL" from `AGENTS.md` > Database & schema. |
| **Integration tests** (`integration`) | ✅ | Real Postgres service container; runs migrations then `apps/api/test/integration`. |
| **Dependency audit** (`dependency-audit`) | ✅ | `bun audit --audit-level=high`. |
| **Secret scan** (`secret-scan`) | ✅ | Gitleaks. |
| **SAST** (`sast-semgrep`) | ✅ | Generic rulesets (`p/typescript`, `p/javascript`, `p/secrets`, `p/owasp-top-ten`) + this repo's own invariant rules in `.semgrep.yml`. |
| **Claude review** (`claude-code-review.yml`) | 🟡 | Wired but disabled by default (`workflow_dispatch` only) — enable the `pull_request` trigger when you have `CLAUDE_CODE_OAUTH_TOKEN` configured. |

### Git hooks (`lefthook.yml`)

| Guardrail | Status | Detail |
|---|---|---|
| **Biome auto-fix** | ✅ | Format + lint staged files on commit. |

### Tests

| Guardrail | Status | Detail |
|---|---|---|
| **Unit tests** (`bun test`, `packages/*` + `apps/*/src`) | ✅ | Pure logic: masking, `decideAccess()`, the status machine, error shapes, Zod contracts. No DB. |
| **Integration tests** (`bun run test:integration`) | ✅ | `apps/api/test/integration` — real Postgres via `app.request()`. Covers audit emission (one row per action), the `audit_event` immutability trigger against a real row, and RBAC through real routes for real signed-in users. Always targets `TEST_DATABASE_URL`, never `DATABASE_URL` — the suite seeds real rows without teardown, so it must never run against a shared/real database (`bun run test:integration:setup` provisions a local one). |
| **Web tests** | ⬜ | No component/e2e suite yet. Add Playwright/Testing Library once there's UI complex enough to justify it — a single-page CRUD form doesn't. |

### Static analysis (`.semgrep.yml`)

| Rule | Closes |
|---|---|
| `pii-inline-db-select-in-service` / `-in-routes` | PII repo-layer boundary — no `db.select()` outside `*.repo.ts`. |
| `audit-emit-outside-service-layer` | `recordAudit()`/`recordAuditBulk()` only from `*.service.ts`. |
| `audit-event-immutable` | No `db.update`/`db.delete` on `auditEvent` anywhere. |
| `no-db-access-in-mcp-tools` | `*.mcp.ts` delegates to `service`, never `repo`/`db`. |

Run these locally with **`bun run rules`** (also the last step of `bun run
check`). Semgrep is a Python tool with no usable npm package, so
`scripts/lint-rules.ts` resolves it at runtime — `semgrep` on PATH, else
`uvx`, else Docker — and skips with install instructions if none is present,
rather than failing a check for someone who has neither Python nor Docker. CI
installs it properly, so the rules gate every merge either way.

Each rule's `message:` is written to say what to do *instead*, not just what's
wrong. That matters more than it sounds: it's what lets a coding agent correct
itself in one turn instead of guessing. Keep new rules to that standard.

**Not a separate rule:** "every emitted audit action is registered" is
enforced by `createAuditRecorder<AuditAction>(...)`'s type specialization in
`apps/api/src/lib/audit.ts` — an unregistered action code fails to
typecheck, so a Semgrep rule or runtime test would be redundant.

### Local tooling

Not gates — nothing here blocks a commit. These make the conventions cheap to
follow (a scaffolder, a formatter) and cheap to check by hand (two focused
reviews). Listed because they're part of how the rules stay true, and because
they need updating when the rules change.

Everything here is tool-neutral except where noted: the workflows live in
`docs/workflows/` as plain markdown, and per-tool files (`.claude/`,
`.github/copilot-instructions.md`, `GEMINI.md`, `.cursor/rules/`) are thin
pointers. See `README.md` > Working with coding agents.

| Tool | Status | Detail |
|---|---|---|
| `bun run new:module` | ✅ | Deterministic scaffolder — generates the module's files and wires the mechanical parts (index re-exports, matrix rows, audit codes, route mount), so those can't be forgotten. Not agent-specific; a script, not a prompt. |
| `PostToolUse` biome hook | ✅ | Formats files immediately after Edit/Write — faster feedback than waiting for the pre-commit hook. Claude Code only; harmless elsewhere. |
| `pii-review` / `audit-trail-check` | ✅ | On-demand focused review for the two invariants Semgrep only partially covers (Semgrep catches the mechanical violation; these check the judgment calls — is a new PII column classified in `docs/Domain.md`, is a new state-changing action's audit event actually meaningful). The checklists live in `docs/workflows/`; `.claude/agents/` are pointers to them. |

## Adding a new guardrail

1. Is the rule mechanically checkable? If yes, it belongs here as a gate —
   not left to review.
2. Prefer the cheapest layer that catches it: a `satisfies`/generic-type
   trick (compile time, free) > Semgrep (static, fast) > a unit test (no DB)
   > an integration test (needs Postgres).
3. Update this doc in the same commit.
4. If the guardrail fires on a real violation, verify it also stays quiet on
   the legitimate code around it — a guardrail nobody trusts gets disabled,
   not fixed.
