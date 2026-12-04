ALTER TABLE "devices" ADD COLUMN "next_poll_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "poll_lease_token" uuid;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "poll_lease_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "poll_failure_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "poll_failure_code" varchar(32);--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "snmp_transport_status" varchar(20) DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "snmp_authentication_status" varchar(20) DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "snmp_metric_status" varchar(20) DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "snmp_metric_fresh_until" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "interfaces" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "interfaces" ADD COLUMN "fresh_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "interfaces" ADD COLUMN "stale_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "interfaces" ADD COLUMN "in_counter_fresh_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "interfaces" ADD COLUMN "out_counter_fresh_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "poll_samples" ADD COLUMN "in_counter_observed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "poll_samples" ADD COLUMN "out_counter_observed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "poll_samples" ADD COLUMN "interface_last_change_ticks" numeric(10, 0);--> statement-breakpoint
UPDATE devices
SET next_poll_at = last_poll_at + make_interval(secs => poll_interval_seconds)
WHERE snmp_enabled AND last_poll_at IS NOT NULL;
--> statement-breakpoint
UPDATE interfaces AS i
SET last_seen_at = i.updated_at,
    fresh_until = i.updated_at + make_interval(secs => 2.0 * d.poll_interval_seconds)
FROM devices AS d
WHERE i.device_id = d.id;
--> statement-breakpoint
CREATE INDEX "devices_snmp_next_poll_idx" ON "devices" USING btree ("next_poll_at","id") WHERE "devices"."snmp_enabled";
