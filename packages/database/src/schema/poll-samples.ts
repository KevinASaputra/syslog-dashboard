import { sql } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  index,
  jsonb,
  numeric,
  pgTable,
  smallint,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { devices } from "./devices.js";
import { interfaces } from "./interfaces.js";

export interface DiskSample {
  index: number;
  name: string | null;
  totalBytes: string;
  usedBytes: string;
}

export const pollSamples = pgTable(
  "poll_samples",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    interfaceId: uuid("interface_id").references(() => interfaces.id, { onDelete: "cascade" }),
    sampledAt: timestamp("sampled_at", { withTimezone: true }).notNull().defaultNow(),
    uptimeTicks: numeric("uptime_ticks", { precision: 30, scale: 0, mode: "bigint" }),
    hostUptimeTicks: numeric("host_uptime_ticks", { precision: 10, scale: 0, mode: "bigint" }),
    inOctets: numeric("in_octets", { precision: 30, scale: 0, mode: "bigint" }),
    outOctets: numeric("out_octets", { precision: 30, scale: 0, mode: "bigint" }),
    inCounterBits: smallint("in_counter_bits"),
    outCounterBits: smallint("out_counter_bits"),
    inCounterObservedAt: timestamp("in_counter_observed_at", { withTimezone: true }),
    outCounterObservedAt: timestamp("out_counter_observed_at", { withTimezone: true }),
    interfaceLastChangeTicks: numeric("interface_last_change_ticks", {
      precision: 10,
      scale: 0,
      mode: "bigint",
    }),
    counterDiscontinuityTicks: numeric("counter_discontinuity_ticks", {
      precision: 10,
      scale: 0,
      mode: "bigint",
    }),
    speedBps: numeric("speed_bps", { precision: 20, scale: 0, mode: "number" }),
    inBytesPerSecond: doublePrecision("in_bytes_per_second"),
    outBytesPerSecond: doublePrecision("out_bytes_per_second"),
    operStatus: varchar("oper_status", { length: 20 }),
    cpuPercent: doublePrecision("cpu_percent"),
    memoryTotalBytes: numeric("memory_total_bytes", { precision: 20, scale: 0, mode: "bigint" }),
    memoryUsedBytes: numeric("memory_used_bytes", { precision: 20, scale: 0, mode: "bigint" }),
    disks: jsonb("disks").$type<DiskSample[]>(),
    partial: boolean("partial"),
  },
  (table) => [
    index("poll_samples_device_time_idx").on(table.deviceId, table.sampledAt),
    index("poll_samples_retention_idx").on(table.sampledAt, table.id),
    index("poll_samples_interface_time_idx").on(table.interfaceId, table.sampledAt),
    index("poll_samples_system_time_idx")
      .on(table.deviceId, table.sampledAt)
      .where(sql`${table.interfaceId} IS NULL`),
  ],
);
