# Security CI (pre-merge gate)

Pull requests targeting `main` run automated quality and security checks before merge. CI files alone do not block merge — enable **branch protection** on `main` after the first green PR.

## Workflows

| Workflow | Jobs | Purpose |
|----------|------|---------|
| [ci.yml](workflows/ci.yml) | `quality`, `dependency-audit`, `secret-scan`, `sast-semgrep` | Typecheck, lint, tests, dependency audit, secret scan, Semgrep SAST |
| [dependabot.yml](dependabot.yml) | — | Weekly dependency update PRs (non-blocking) |

## Required status checks (branch protection)

After workflows run successfully once on a test PR, configure **Settings → Branches → `main`**:

1. Require a pull request before merging
2. Require status checks to pass before merging:
   - `quality`
   - `dependency-audit`
   - `secret-scan`
   - `sast-semgrep`
3. (Recommended) Require branches to be up to date before merging

## Local parity

Run the same checks locally before pushing:

```bash
bun install --frozen-lockfile
bun run typecheck
bun run lint
bun run test
bun audit --audit-level=high
```

Semgrep (optional; matches CI rulesets):

```bash
docker run --rm -v "$PWD:/src" -w /src semgrep/semgrep semgrep ci \
  --config p/typescript \
  --config p/javascript \
  --config p/secrets \
  --config p/owasp-top-ten \
  --config .semgrep.yml
```

This starter's own invariant rules (PII repo-layer boundary, audit-emission layer) live in [`.semgrep.yml`](../.semgrep.yml). Ignored paths: [`.semgrepignore`](../.semgrepignore).

## Dependency audit policy

- **Blocking:** `bun audit --audit-level=high` (high and critical advisories fail CI)
- **Transitive fixes:** root [`package.json`](../package.json) `overrides`
- **Exceptions:** avoid `bun audit --ignore=…` unless documented in a tracked issue

## Out of scope (follow-up)

- Container image scan (Trivy)
- SARIF upload for Semgrep/Gitleaks
