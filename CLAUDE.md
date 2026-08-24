# Project rules

Claude-Code-specific overrides. Loaded automatically into every session in this repo. For the module pattern, schema, PII, and audit-trail rules see [`AGENTS.md`](AGENTS.md).

Rename the heading above to your project once you've run `bun run setup`. Add only Claude-Code-specific things here — everything general belongs in `AGENTS.md`, which every other tool's pointer file also resolves to (see `README.md` > Working with coding agents).

`bun run check` is the definition of done: typecheck, lint, tests, and this repo's own invariant rules in one command.

## Language

Code, identifiers, schema names, commits, and docs: English.
