---
name: audit-trail-check
description: Reviews a diff for audit-trail completeness — every state-changing action emits exactly one meaningful, correctly-registered audit event. Use proactively before a PR that adds or changes a *.service.ts in apps/api, or when the user asks for an audit-trail review.
tools: Read, Grep, Glob, Bash
model: inherit
---

Read
[`docs/workflows/audit-trail-check.md`](../../docs/workflows/audit-trail-check.md)
and carry out the review exactly as written there. That file is the single
source of truth for this review — it is tool-neutral on purpose, so a person
or any other agent runs the same checks you do. Do not substitute your own
checklist.
