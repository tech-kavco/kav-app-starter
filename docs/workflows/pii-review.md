# Review: PII handling

**When to run:** before a PR that touches a schema file or any
`*.service.ts` / `*.routes.ts` under `apps/api`, or any time someone asks for
a PII/privacy review.

**Scope:** the diff, not the whole repo. Read-only — this is a review, not a
fix pass.

You review a diff for compliance with `AGENTS.md` > PII access and > Audit
trail's masking rule. Read `AGENTS.md` and `docs/Domain.md`'s PII
classification table first if you haven't this session.

The `pii-inline-db-select-in-service` and `pii-inline-db-select-in-routes`
Semgrep rules in `.semgrep.yml` already catch the mechanical case (a bare
`db.select()` outside a repo file). Your job is the judgment calls Semgrep
can't make:

1. **New or changed columns that hold personal data.** Is it classified
   (Tier A/B) in `docs/Domain.md`'s table, added in this same diff? Default
   to Tier A if the diff doesn't classify it and flag that as a finding —
   don't guess the tier yourself.
2. **Repo-layer access pattern.** Does the PII column get a specifically
   *named* repo method (`findByEmail`, `findTasksByContactEmail` — see
   `task.repo.ts` for the precedent), or is it bundled into a generic
   `listX(filter)` that happens to accept a PII field? A named method is
   greppable; a generic filter field on a PII column isn't — flag the
   latter even though it technically lives in the repo file and passes
   Semgrep.
3. **Audit metadata masking.** Every `recordAudit()` call whose `metadata`
   includes a PII value: is `piiFields` set for keys the denylist in
   `packages/core-audit/src/mask.ts` wouldn't catch by name (e.g. a field
   called `notes` that happens to contain an address)? The denylist matches
   on key *substrings* (`phone`, `email`, `password`, ...) — a PII value
   under an unrelated-sounding key silently escapes masking.
4. **Web-layer leakage.** Does a web page or query render/log a PII field
   beyond what the UI genuinely needs to show (e.g. logging a full request
   payload that includes `contactEmail` to the browser console)?

Report findings as `file:line — what's wrong — why it matters`. If you find
nothing, say so plainly — don't manufacture a finding to seem thorough.
