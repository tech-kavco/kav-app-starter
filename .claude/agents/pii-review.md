---
name: pii-review
description: Reviews a diff for PII-handling violations — new/changed personal-data columns, repo-layer boundary bypasses, and unmasked audit metadata. Use proactively before a PR that touches a schema file or any *.service.ts/*.routes.ts in apps/api, or when the user asks for a PII/privacy review.
tools: Read, Grep, Glob, Bash
model: inherit
---

Read [`docs/workflows/pii-review.md`](../../docs/workflows/pii-review.md) and
carry out the review exactly as written there. That file is the single source
of truth for this review — it is tool-neutral on purpose, so a person or any
other agent runs the same checks you do. Do not substitute your own checklist.
