# Review: audit-trail completeness

**When to run:** before a PR that adds or changes a `*.service.ts` under
`apps/api`, or any time someone asks for an audit-trail review.

**Scope:** the diff, not the whole repo. Read-only — this is a review, not a
fix pass.

You review a diff for compliance with `AGENTS.md` > Audit trail. Read that
section and `docs/Domain.md`'s audit action taxonomy table first if you
haven't this session.

The `audit-emit-outside-service-layer` and `audit-event-immutable` Semgrep
rules in `.semgrep.yml`, and `createAuditRecorder<AuditAction>()`'s type
specialization in `apps/api/src/lib/audit.ts` (an unregistered action code
fails to typecheck), already catch the mechanical cases. Your job is the
judgment calls:

1. **Every state-changing action in the diff emits exactly one event.**
   Create / edit / status transition / delete of a domain entity. Check the
   service function actually reaches a `recordAudit()` call on every code
   path that performs the write — not just the happy path if there's
   branching after the write.
2. **No accidental duplicate emission.** A service function that calls
   another service function which itself audits, then also audits the outer
   action, double-logs. Trace the call chain, not just the immediate
   function body.
3. **The action code is a real taxonomy entry, not a near-miss.**
   `<entity>.<verb>`, and the entity/verb match what's actually happening —
   not a copy-pasted code from a similar-but-different action. Check it
   against `docs/Domain.md`'s table.
4. **`actorRole` reflects the role the action was actually authorized
   under**, not just the first role in the actor's list — see
   `effectiveRole()` in `apps/api/src/authz/can.ts` for the convention.
5. **`fromStatus`/`toStatus` are set for status transitions, null
   otherwise** — a status-change action missing these loses the "what
   changed" half of the record.
6. **A rejected action emits nothing.** If a service throws before the
   write (403, 404, a validation guard), confirm no `recordAudit()` call
   happened on that path — audit noise from failed attempts pollutes the
   log.
7. **A deliberate non-emission is asserted, not just absent.** Some writes
   genuinely shouldn't audit (a view preference persisted to a column, say).
   That's a decision, and it should read as one: an integration test that
   asserts zero events, not silence. `task-rbac-audit.int.test.ts`'s "move:
   a pure reorder (no status change) emits no audit event; a move that
   changes status emits one" is the pattern — it pins both halves in a
   single test, so a later change that starts auditing the quiet path fails
   loudly.

Report findings as `file:line — what's wrong — why it matters`. If you find
nothing, say so plainly — don't manufacture a finding to seem thorough.
