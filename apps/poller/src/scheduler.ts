import { credentialKeyFromEnvironment, decryptSecret } from "@syslog/core/credentials";
import { pollDevice, type SnmpDeviceConfig, SnmpPollError } from "@syslog/snmp/client";
import { Pool } from "pg";
import { integerEnvironment } from "./config.js";
import { savePoll } from "./persistence.js";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  database: process.env.POSTGRES_DB,
  user: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  host: process.env.POSTGRES_HOST,
  port: process.env.POSTGRES_PORT ? Number(process.env.POSTGRES_PORT) : undefined,
  max: 5,
  connectionTimeoutMillis: 5_000,
});
const key = credentialKeyFromEnvironment();
const concurrency = integerEnvironment("POLL_CONCURRENCY", 5, 1, 100);
const snmpOptions = {
  timeoutMs: integerEnvironment("SNMP_TIMEOUT_MS", 3000, 1, 60_000),
  retries: integerEnvironment("SNMP_RETRIES", 1, 0, 5),
  requestConcurrency: integerEnvironment("SNMP_REQUEST_CONCURRENCY", 3, 1, 10),
  pollTimeoutMs: integerEnvironment("SNMP_POLL_TIMEOUT_MS", 45_000, 1, 300_000),
};

interface PollableDevice {
  id: string;
  ip_address: string;
  snmp_username: string | null;
  snmp_security_level: SnmpDeviceConfig["securityLevel"] | null;
  snmp_auth_protocol: SnmpDeviceConfig["authProtocol"] | null;
  snmp_auth_secret_encrypted: string | null;
  snmp_privacy_protocol: SnmpDeviceConfig["privacyProtocol"] | null;
  snmp_privacy_secret_encrypted: string | null;
  last_poll_at: string | null;
}

function deviceConfig(device: PollableDevice): SnmpDeviceConfig {
  const {
    ip_address,
    snmp_username,
    snmp_security_level,
    snmp_auth_protocol,
    snmp_auth_secret_encrypted,
    snmp_privacy_protocol,
    snmp_privacy_secret_encrypted,
  } = device;
  if (!snmp_username || !snmp_security_level || !snmp_auth_protocol || !snmp_auth_secret_encrypted)
    throw new Error("SNMPv3 credentials incomplete");
  return {
    host: ip_address,
    username: snmp_username,
    securityLevel: snmp_security_level,
    authProtocol: snmp_auth_protocol,
    authKey: decryptSecret(snmp_auth_secret_encrypted, key),
    ...(snmp_security_level === "authPriv" && snmp_privacy_secret_encrypted
      ? {
          privacyProtocol: snmp_privacy_protocol ?? "aes",
          privacyKey: decryptSecret(snmp_privacy_secret_encrypted, key),
        }
      : {}),
  };
}

async function poll(device: PollableDevice): Promise<void> {
  let data: Awaited<ReturnType<typeof pollDevice>> | null;
  try {
    data = await pollDevice(deviceConfig(device), snmpOptions);
  } catch (error) {
    if (!(error instanceof SnmpPollError)) throw error;
    console.warn("[poller] SNMP unavailable", device.ip_address, error.message);
    data = null;
  }
  if (data?.warnings.length)
    console.warn("[poller] Partial SNMP poll", device.ip_address, data.warnings.join(" | "));
  await savePoll(pool, device.id, device.last_poll_at, data);
}

export async function runPollCycle(): Promise<void> {
  const { rows: devices } = await pool.query<PollableDevice>(
    `SELECT id, host(ip_address) AS ip_address, snmp_username, snmp_security_level,
      snmp_auth_protocol, snmp_auth_secret_encrypted, snmp_privacy_protocol,
      snmp_privacy_secret_encrypted, last_poll_at::text
    FROM devices WHERE snmp_enabled AND (
      last_poll_at IS NULL OR last_poll_at <= now() - make_interval(secs => poll_interval_seconds)
    ) ORDER BY last_poll_at NULLS FIRST, id`,
  );
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, devices.length) }, async () => {
      for (let device = devices[next++]; device; device = devices[next++]) {
        try {
          await poll(device);
        } catch (error) {
          console.error(
            "[poller] Configuration or persistence failed",
            device.ip_address,
            error instanceof Error ? error.message : "unknown error",
          );
        }
      }
    }),
  );
}

export async function closePoller(): Promise<void> {
  await pool.end();
}
