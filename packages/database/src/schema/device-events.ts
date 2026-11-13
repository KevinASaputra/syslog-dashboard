import { index, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

import { devices } from "./devices.js";

export const deviceEvents = pgTable(
  "device_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    previousStatus: varchar("previous_status", { length: 20 }),
    currentStatus: varchar("current_status", { length: 20 }).notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("device_events_device_time_idx").on(table.deviceId, table.occurredAt)],
);
