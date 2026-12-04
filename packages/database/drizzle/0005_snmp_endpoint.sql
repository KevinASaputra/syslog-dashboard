ALTER TABLE "devices" ADD COLUMN "snmp_host" varchar(253);--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "snmp_port" integer DEFAULT 161 NOT NULL;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_snmp_port_range" CHECK ("devices"."snmp_port" between 1 and 65535);