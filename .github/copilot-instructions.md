# Copilot instructions

The instructions for this repo live in [`AGENTS.md`](../AGENTS.md) at the
repo root. Read it before making changes — it defines the module pattern, the
PII rules, and the audit-trail rules, all of which are enforced mechanically
and will fail CI if ignored.

Two things worth knowing up front:

- `bun run check` is the definition of done (typecheck + lint + tests + this
  repo's own invariant rules). Don't report work as finished until it passes.
- `bun run new:module <name>` scaffolds a module correctly. Prefer it over
  hand-writing the files.

This file is a pointer on purpose. `AGENTS.md` is the single source of truth
so the guidance can't drift between tools — keep it that way rather than
copying rules here.
