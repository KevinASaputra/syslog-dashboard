import { bigint, index, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

import { devices } from "./devices.js";
import { interfaces } from "./interfaces.js";

export const pollSamples = pgTable(
  "poll_samples",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    interfaceId: uuid("interface_id").references(() => interfaces.id, { onDelete: "cascade" }),
    sampledAt: timestamp("sampled_at", { withTimezone: true }).notNull().defaultNow(),
    uptimeTicks: bigint("uptime_ticks", { mode: "bigint" }),
    inOctets: bigint("in_octets", { mode: "bigint" }),
    outOctets: bigint("out_octets", { mode: "bigint" }),
    operStatus: varchar("oper_status", { length: 20 }),
  },
  (table) => [
    index("poll_samples_device_time_idx").on(table.deviceId, table.sampledAt),
    index("poll_samples_interface_time_idx").on(table.interfaceId, table.sampledAt),
  ],
);
