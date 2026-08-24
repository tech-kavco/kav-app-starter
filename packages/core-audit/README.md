# @app/core-audit

Immutable audit trail: the `audit_event` table, PII-safe metadata masking,
per-request Who/Where context, and an injectable `recordAudit()`.

## Wiring into an app

1. Re-export `auditEvent` from your app's `db/schema/index.ts` so it's part of
   the schema Drizzle migrates:

   ```ts
   export { auditEvent } from '@app/core-audit'
   ```

2. Generate the table's initial migration as usual:

   ```bash
   bun run db:generate --name audit_event
   ```

3. **Required:** append the append-only trigger. `sql/audit-event-immutable.sql`
   in this package is the authoritative source — drizzle-kit cannot generate
   it (there's no DSL for triggers). Either paste its contents into a new
   custom migration (`drizzle-kit generate --custom --name audit_event_immutable`)
   or add it as a `--> statement-breakpoint`-separated block appended to the
   migration from step 2. Skipping this step means the "append-only" guarantee
   this package advertises does not actually hold in your database.

4. At startup, bind the recorder to your db instance:

   ```ts
   import { createAuditRecorder } from '@app/core-audit'
   import { db } from './lib/db'
   import { logger } from '@app/core-obs'

   export const { recordAudit, recordAuditBulk } = createAuditRecorder(db, {
     onError: (err, ctx) => logger.error('failed to record audit event', err, ctx),
   })
   ```

   Specialize the generic for compile-time-checked action codes once you have
   a closed action union: `createAuditRecorder<MyActionUnion>(db, ...)`.

5. Wire `auditContextMiddleware()` into your Hono app, after whatever
   middleware sets `user` and `requestId` on the context.

See `AGENTS.md` at the repo root for the full audit-trail rules (when to call
`recordAudit`, PII masking, immutability, action-code registration).
