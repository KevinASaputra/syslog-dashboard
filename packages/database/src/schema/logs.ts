import {
  index,
  inet,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { devices } from "./devices.js";

export const logs = pgTable(
  "logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    eventTimestamp: timestamp("event_timestamp", { withTimezone: true }),
    sourceIp: inet("source_ip").notNull(),
    sourcePort: integer("source_port"),
    transport: varchar("transport", { length: 20 }).notNull(),
    deviceId: uuid("device_id").references(() => devices.id, {
      onDelete: "set null",
    }),
    hostname: varchar("hostname", { length: 255 }),
    facility: smallint("facility"),
    severity: smallint("severity"),
    application: varchar("application", { length: 255 }),
    processId: varchar("process_id", { length: 100 }),
    messageId: varchar("message_id", { length: 255 }),
    message: text("message").notNull(),
    rawMessage: text("raw_message").notNull(),
    structuredData: jsonb("structured_data"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    index("logs_received_at_idx").on(table.receivedAt),
    index("logs_received_cursor_idx").on(table.receivedAt, table.id),
    index("logs_severity_received_cursor_idx").on(table.severity, table.receivedAt, table.id),
    index("logs_device_received_at_idx").on(table.deviceId, table.receivedAt),
    index("logs_severity_idx").on(table.severity),
    index("logs_source_ip_idx").on(table.sourceIp),
  ],
);

export type LogRecord = typeof logs.$inferSelect;
export type NewLogRecord = typeof logs.$inferInsert;
