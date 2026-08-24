---
description: Scaffold a new API + web module following this repo's module pattern
---

Read [`docs/workflows/new-module.md`](../../docs/workflows/new-module.md) and
follow it to add a module named `$ARGUMENTS` (kebab-case, singular — e.g.
`project`, `comment`). If no name was given, ask for one.

Start by running `bun run new:module $ARGUMENTS`, which generates the files
and wires the mechanical parts; the document covers what it leaves to you.

<!--
Deliberately a pointer, not the content. The workflow itself is tool-neutral
prose that a person or any coding agent should be able to follow, so it lives
in docs/ where everything can reach it. Duplicating it here would create a
second copy to drift.
-->
