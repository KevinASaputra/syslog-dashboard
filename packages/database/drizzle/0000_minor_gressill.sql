CREATE TYPE "public"."device_type" AS ENUM('router', 'switch', 'firewall', 'windows_server', 'linux_server', 'unknown');--> statement-breakpoint
CREATE TABLE "devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(150) NOT NULL,
	"hostname" varchar(255),
	"ip_address" "inet" NOT NULL,
	"device_type" "device_type" DEFAULT 'unknown' NOT NULL,
	"vendor" varchar(100),
	"model" varchar(150),
	"syslog_enabled" boolean DEFAULT true NOT NULL,
	"last_log_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"event_timestamp" timestamp with time zone,
	"source_ip" "inet" NOT NULL,
	"source_port" integer,
	"transport" varchar(20) NOT NULL,
	"device_id" uuid,
	"hostname" varchar(255),
	"facility" smallint,
	"severity" smallint,
	"application" varchar(255),
	"process_id" varchar(100),
	"message_id" varchar(255),
	"message" text NOT NULL,
	"raw_message" text NOT NULL,
	"structured_data" jsonb,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "logs" ADD CONSTRAINT "logs_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "devices_ip_address_unique" ON "devices" USING btree ("ip_address");--> statement-breakpoint
CREATE INDEX "devices_device_type_idx" ON "devices" USING btree ("device_type");--> statement-breakpoint
CREATE INDEX "logs_received_at_idx" ON "logs" USING btree ("received_at");--> statement-breakpoint
CREATE INDEX "logs_device_received_at_idx" ON "logs" USING btree ("device_id","received_at");--> statement-breakpoint
CREATE INDEX "logs_severity_idx" ON "logs" USING btree ("severity");--> statement-breakpoint
CREATE INDEX "logs_source_ip_idx" ON "logs" USING btree ("source_ip");