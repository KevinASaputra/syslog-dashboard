import {
  bigint,
  boolean,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { devices } from "./devices.js";

export const interfaces = pgTable(
  "interfaces",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    index: bigint("if_index", { mode: "number" }).notNull(),
    name: varchar("name", { length: 255 }),
    description: varchar("description", { length: 500 }),
    adminUp: boolean("admin_up"),
    operUp: boolean("oper_up"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("interfaces_device_index_unique").on(table.deviceId, table.index)],
);
