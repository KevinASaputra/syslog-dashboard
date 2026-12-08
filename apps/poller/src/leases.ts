import { randomUUID } from "node:crypto";
import type { SnmpDeviceConfig, SnmpV3DeviceConfig } from "@syslog/snmp/client";
import type { Pool } from "pg";

export interface PollableDevice {
  id: string;
  snmp_host: string;
  snmp_port: number;
  snmp_version: NonNullable<SnmpDeviceConfig["version"]>;
  snmp_community_encrypted: string | null;
  snmp_username: string | null;
  snmp_security_level: SnmpV3DeviceConfig["securityLevel"] | null;
  snmp_auth_protocol: SnmpV3DeviceConfig["authProtocol"] | null;
  snmp_auth_secret_encrypted: string | null;
  snmp_privacy_protocol: SnmpV3DeviceConfig["privacyProtocol"] | null;
  snmp_privacy_secret_encrypted: string | null;
  poll_lease_token: string;
  settings_revision: string;
}

export async function claimDevices(
  pool: Pool,
  limit: number,
  leaseMs: number,
): Promise<PollableDevice[]> {
  const { rows } = await pool.query<PollableDevice>(
    `WITH due AS (
      SELECT id FROM devices
      WHERE snmp_enabled AND next_poll_at <= statement_timestamp()
        AND (poll_lease_expires_at IS NULL OR poll_lease_expires_at <= statement_timestamp())
      ORDER BY next_poll_at, id
      LIMIT $1 FOR UPDATE SKIP LOCKED
    )
    UPDATE devices AS d SET poll_lease_token=$2,
      poll_lease_expires_at=clock_timestamp() + $3::integer * interval '1 millisecond'
    FROM due WHERE d.id=due.id
    RETURNING d.id, COALESCE(d.snmp_host, host(d.ip_address)) AS snmp_host,
      d.snmp_port, d.snmp_version, d.snmp_community_encrypted, d.snmp_username, d.snmp_security_level,
      d.snmp_auth_protocol, d.snmp_auth_secret_encrypted, d.snmp_privacy_protocol,
      d.snmp_privacy_secret_encrypted, d.poll_lease_token, d.updated_at::text AS settings_revision`,
    [limit, randomUUID(), leaseMs],
  );
  return rows;
}

export async function releasePolls(pool: Pool, devices: PollableDevice[]): Promise<void> {
  if (!devices.length) return;
  await pool.query(
    `UPDATE devices AS d SET poll_lease_token=NULL, poll_lease_expires_at=NULL
    FROM unnest($1::uuid[], $2::uuid[]) AS claims(id, token)
    WHERE d.id=claims.id AND d.poll_lease_token=claims.token`,
    [devices.map(({ id }) => id), devices.map(({ poll_lease_token }) => poll_lease_token)],
  );
}
