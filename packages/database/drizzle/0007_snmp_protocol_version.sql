-- Keep the original protocol for every existing row, then set the insertion default.
ALTER TABLE "devices" ADD COLUMN "snmp_version" varchar(3) DEFAULT 'v3' NOT NULL;--> statement-breakpoint
ALTER TABLE "devices" ALTER COLUMN "snmp_version" SET DEFAULT 'v2c';--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "snmp_community_encrypted" text;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_snmp_version_supported" CHECK ("devices"."snmp_version" in ('v2c', 'v3'));--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_snmp_v2c_community_required" CHECK ("devices"."snmp_version" <> 'v2c' or not "devices"."snmp_enabled" or nullif(btrim("devices"."snmp_community_encrypted"), '') is not null);
