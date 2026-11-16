"use server";

import { isIP } from "node:net";
import { credentialKeyFromEnvironment, encryptSecret } from "@syslog/core/credentials";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/require-permission";
import { getPool } from "@/lib/db";

const deviceTypes = [
  "router",
  "switch",
  "firewall",
  "windows_server",
  "linux_server",
  "unknown",
] as const;
const authProtocols = ["sha", "sha256", "sha384", "sha512"] as const;

export async function createDevice(formData: FormData): Promise<void> {
  await requirePermission("devices:write");
  const name = String(formData.get("name") ?? "").trim();
  const address = String(formData.get("ipAddress") ?? "").trim();
  const hostname = String(formData.get("hostname") ?? "").trim();
  const type = String(formData.get("deviceType") ?? "unknown");
  const enabled = formData.get("snmpEnabled") === "on";
  const username = String(formData.get("snmpUsername") ?? "").trim();
  const security = String(formData.get("securityLevel") ?? "authPriv");
  const authProtocol = String(formData.get("authProtocol") ?? "sha256");
  const authSecret = String(formData.get("authSecret") ?? "");
  const privacyProtocol = String(formData.get("privacyProtocol") ?? "aes");
  const privacySecret = String(formData.get("privacySecret") ?? "");
  const interval = Number(formData.get("pollIntervalSeconds") ?? 60);
  if (!name || name.length > 150 || isIP(address) === 0)
    throw new Error("Device name and valid IP address are required.");
  if (!(deviceTypes as readonly string[]).includes(type)) throw new Error("Invalid device type.");
  if (!Number.isInteger(interval) || interval < 15 || interval > 3600)
    throw new Error("Polling interval must be 15–3600 seconds.");
  if (
    enabled &&
    (!username ||
      username.length > 150 ||
      !(security === "authPriv" || security === "authNoPriv") ||
      !(authProtocols as readonly string[]).includes(authProtocol) ||
      authSecret.length < 8 ||
      authSecret.length > 1024 ||
      (security === "authPriv" &&
        (privacyProtocol !== "aes" || privacySecret.length < 8 || privacySecret.length > 1024)))
  )
    throw new Error("Valid SNMPv3 username, authentication protocol, and secrets are required.");
  const key = enabled ? credentialKeyFromEnvironment() : null;
  const authEncrypted = key ? encryptSecret(authSecret, key) : null;
  const privacyEncrypted =
    key && security === "authPriv" ? encryptSecret(privacySecret, key) : null;
  await getPool().query(
    "INSERT INTO devices (name,hostname,ip_address,device_type,snmp_enabled,snmp_username,snmp_security_level,snmp_auth_protocol,snmp_privacy_protocol,snmp_auth_secret_encrypted,snmp_privacy_secret_encrypted,poll_interval_seconds) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
    [
      name,
      hostname || null,
      address,
      type,
      enabled,
      enabled ? username : null,
      enabled ? security : null,
      enabled ? authProtocol : null,
      enabled && security === "authPriv" ? privacyProtocol : null,
      authEncrypted,
      privacyEncrypted,
      interval,
    ],
  );
  redirect("/dashboard/devices");
}
