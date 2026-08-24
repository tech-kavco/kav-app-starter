-- Custom migration. Verbatim copy of packages/core-audit/sql/audit-event-immutable.sql
-- — drizzle-kit cannot generate this from the Drizzle schema (no DSL for
-- triggers), so it is hand-copied here. If you change that file, change this
-- one too (or add a follow-up migration).

-- Enforce append-only immutability for audit_event at the DATABASE level.
-- Rows may be inserted but NEVER updated or deleted by anyone — including the
-- application and the table owner via the normal write path. Corrections are
-- made by appending a compensating row.

-- 1. Trigger function that always rejects the modifying operation. Triggers
--    fire regardless of the connecting role, so this holds even if the app
--    connects as the table owner (REVOKE alone would not stop the owner).
CREATE OR REPLACE FUNCTION audit_event_block_modify()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_event is append-only: % is not permitted', TG_OP
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER audit_event_no_update
  BEFORE UPDATE ON "audit_event"
  FOR EACH ROW EXECUTE FUNCTION audit_event_block_modify();
--> statement-breakpoint
CREATE TRIGGER audit_event_no_delete
  BEFORE DELETE ON "audit_event"
  FOR EACH ROW EXECUTE FUNCTION audit_event_block_modify();
--> statement-breakpoint
CREATE TRIGGER audit_event_no_truncate
  BEFORE TRUNCATE ON "audit_event"
  FOR EACH STATEMENT EXECUTE FUNCTION audit_event_block_modify();
--> statement-breakpoint
-- 2. Defense in depth: revoke modifying privileges from PUBLIC. In production
--    the app should additionally run under a least-privilege role granted only
--    INSERT + SELECT on this table.
REVOKE UPDATE, DELETE, TRUNCATE ON "audit_event" FROM PUBLIC;
