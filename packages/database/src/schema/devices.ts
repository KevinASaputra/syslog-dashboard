import {
  boolean,
  index,
  inet,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
export const deviceTypeEnum = pgEnum("device_type", [
  "router",
  "switch",
  "firewall",
  "windows_server",
  "linux_server",
  "unknown",
]);

export const devices = pgTable(
  "devices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 150 }).notNull(),
    hostname: varchar("hostname", { length: 255 }),
    sysDescription: text("sys_description"),
    ipAddress: inet("ip_address").notNull(),
    deviceType: deviceTypeEnum("device_type").notNull().default("unknown"),
    vendor: varchar("vendor", { length: 100 }),
    model: varchar("model", { length: 150 }),
    syslogEnabled: boolean("syslog_enabled").notNull().default(true),
    snmpEnabled: boolean("snmp_enabled").notNull().default(false),
    snmpUsername: varchar("snmp_username", { length: 150 }),
    snmpSecurityLevel: varchar("snmp_security_level", { length: 20 }),
    snmpAuthProtocol: varchar("snmp_auth_protocol", { length: 20 }),
    snmpPrivacyProtocol: varchar("snmp_privacy_protocol", { length: 20 }),
    snmpAuthSecretEncrypted: text("snmp_auth_secret_encrypted"),
    snmpPrivacySecretEncrypted: text("snmp_privacy_secret_encrypted"),
    pollIntervalSeconds: integer("poll_interval_seconds").notNull().default(60),
    status: varchar("status", { length: 20 }).notNull().default("unknown"),
    lastPollAt: timestamp("last_poll_at", { withTimezone: true }),
    lastLogAt: timestamp("last_log_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("devices_ip_address_unique").on(table.ipAddress),
    index("devices_device_type_idx").on(table.deviceType),
  ],
);

export type Device = typeof devices.$inferSelect;
export type NewDevice = typeof devices.$inferInsert;
