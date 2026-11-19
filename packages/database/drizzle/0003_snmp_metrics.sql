ALTER TABLE devices ADD COLUMN sys_description text;
--> statement-breakpoint
ALTER TABLE poll_samples
  ADD COLUMN host_uptime_ticks numeric(10,0),
  ADD COLUMN in_counter_bits smallint,
  ADD COLUMN out_counter_bits smallint,
  ADD COLUMN counter_discontinuity_ticks numeric(10,0),
  ADD COLUMN speed_bps numeric(20,0),
  ADD COLUMN in_bytes_per_second double precision,
  ADD COLUMN out_bytes_per_second double precision,
  ADD COLUMN cpu_percent double precision,
  ADD COLUMN memory_total_bytes numeric(20,0),
  ADD COLUMN memory_used_bytes numeric(20,0),
  ADD COLUMN disks jsonb,
  ADD COLUMN partial boolean;
--> statement-breakpoint
-- Keep the most recent interface row and attach older history to it.
WITH ranked AS (
  SELECT id, first_value(id) OVER (
    PARTITION BY device_id, if_index ORDER BY updated_at DESC, id DESC
  ) AS retained_id
  FROM interfaces
)
UPDATE poll_samples s SET interface_id = r.retained_id
FROM ranked r
WHERE s.interface_id = r.id AND r.id <> r.retained_id;
--> statement-breakpoint
WITH ranked AS (
  SELECT id, row_number() OVER (
    PARTITION BY device_id, if_index ORDER BY updated_at DESC, id DESC
  ) AS position
  FROM interfaces
)
DELETE FROM interfaces i USING ranked r WHERE i.id = r.id AND r.position > 1;
--> statement-breakpoint
CREATE UNIQUE INDEX interfaces_device_index_unique ON interfaces(device_id, if_index);
--> statement-breakpoint
DROP INDEX interfaces_device_idx;
--> statement-breakpoint
CREATE INDEX poll_samples_system_time_idx ON poll_samples(device_id, sampled_at)
  WHERE interface_id IS NULL;
