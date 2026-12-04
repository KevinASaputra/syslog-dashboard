SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "logs_received_cursor_idx" ON "logs" USING btree ("received_at","id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "logs_severity_received_cursor_idx" ON "logs" USING btree ("severity","received_at","id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "poll_samples_retention_idx" ON "poll_samples" USING btree ("sampled_at","id");
--> statement-breakpoint
-- A failed concurrent build can leave an invalid index with the expected name.
DO $validate$
BEGIN
  IF (SELECT count(*) = 3 AND bool_and(indisvalid AND indisready) FROM pg_index
      WHERE indexrelid IN (to_regclass('logs_received_cursor_idx'),
        to_regclass('logs_severity_received_cursor_idx'), to_regclass('poll_samples_retention_idx')))
     IS NOT TRUE THEN
    RAISE EXCEPTION 'Phase 6 indexes must be present and valid';
  END IF;
END
$validate$;
