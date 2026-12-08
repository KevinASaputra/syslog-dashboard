import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  inet,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  pgView,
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
    snmpHost: varchar("snmp_host", { length: 253 }),
    snmpPort: integer("snmp_port").notNull().default(161),
    snmpVersion: varchar("snmp_version", { length: 3, enum: ["v2c", "v3"] })
      .notNull()
      .default("v2c"),
    snmpCommunityEncrypted: text("snmp_community_encrypted"),
    snmpUsername: varchar("snmp_username", { length: 150 }),
    snmpSecurityLevel: varchar("snmp_security_level", { length: 20 }),
    snmpAuthProtocol: varchar("snmp_auth_protocol", { length: 20 }),
    snmpPrivacyProtocol: varchar("snmp_privacy_protocol", { length: 20 }),
    snmpAuthSecretEncrypted: text("snmp_auth_secret_encrypted"),
    snmpPrivacySecretEncrypted: text("snmp_privacy_secret_encrypted"),
    pollIntervalSeconds: integer("poll_interval_seconds").notNull().default(60),
    status: varchar("status", { length: 20 }).notNull().default("unknown"),
    lastPollAt: timestamp("last_poll_at", { withTimezone: true }),
    nextPollAt: timestamp("next_poll_at", { withTimezone: true }).notNull().defaultNow(),
    pollLeaseToken: uuid("poll_lease_token"),
    pollLeaseExpiresAt: timestamp("poll_lease_expires_at", { withTimezone: true }),
    pollFailureCount: integer("poll_failure_count").notNull().default(0),
    pollFailureCode: varchar("poll_failure_code", { length: 32 }),
    snmpTransportStatus: varchar("snmp_transport_status", { length: 20 })
      .notNull()
      .default("unknown"),
    snmpAuthenticationStatus: varchar("snmp_authentication_status", { length: 20 })
      .notNull()
      .default("unknown"),
    snmpMetricStatus: varchar("snmp_metric_status", { length: 20 }).notNull().default("unknown"),
    snmpMetricFreshUntil: jsonb("snmp_metric_fresh_until")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    lastLogAt: timestamp("last_log_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("devices_ip_address_unique").on(table.ipAddress),
    index("devices_device_type_idx").on(table.deviceType),
    check("devices_snmp_port_range", sql`${table.snmpPort} between 1 and 65535`),
    check("devices_snmp_version_supported", sql`${table.snmpVersion} in ('v2c', 'v3')`),
    check(
      "devices_snmp_v2c_community_required",
      sql`${table.snmpVersion} <> 'v2c' or not ${table.snmpEnabled} or nullif(btrim(${table.snmpCommunityEncrypted}), '') is not null`,
    ),
    index("devices_snmp_next_poll_idx")
      .on(table.nextPollAt, table.id)
      .where(sql`${table.snmpEnabled}`),
  ],
);

export type Device = typeof devices.$inferSelect;
export type NewDevice = typeof devices.$inferInsert;

// The web role can check whether a secret exists without permission to read it.
export const deviceCredentialPresence = pgView("device_credential_presence", {
  id: uuid("id").notNull(),
  hasCommunity: boolean("has_community").notNull(),
  hasAuthSecret: boolean("has_auth_secret").notNull(),
  hasPrivacySecret: boolean("has_privacy_secret").notNull(),
}).as(sql`SELECT id,
  nullif(btrim(snmp_community_encrypted), '') IS NOT NULL AS has_community,
  nullif(btrim(snmp_auth_secret_encrypted), '') IS NOT NULL AS has_auth_secret,
  nullif(btrim(snmp_privacy_secret_encrypted), '') IS NOT NULL AS has_privacy_secret
  FROM "public"."devices"`);
