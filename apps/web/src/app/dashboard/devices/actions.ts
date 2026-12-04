"use server";

import { isIP } from "node:net";
import { can } from "@syslog/core/auth";
import { credentialKeyFromEnvironment, encryptSecret } from "@syslog/core/credentials";
import { postgresErrorCode } from "@syslog/database/pool";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/require-permission";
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
const dnsLabel = /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i;

export async function createDevice(formData: FormData): Promise<void> {
  const user = await requireUser();
  if (!can(user.role, "devices:write")) redirect("/dashboard/devices/new");
  const name = String(formData.get("name") ?? "").trim();
  const address = String(formData.get("ipAddress") ?? "").trim();
  const hostname = String(formData.get("hostname") ?? "").trim();
  const type = String(formData.get("deviceType") ?? "unknown");
  const enabled = formData.get("snmpEnabled") === "on";
  const snmpHost = String(formData.get("snmpHost") ?? "").trim();
  const snmpPort = Number(String(formData.get("snmpPort") ?? "").trim() || "161");
  const username = String(formData.get("snmpUsername") ?? "").trim();
  const security = String(formData.get("securityLevel") ?? "authPriv");
  const authProtocol = String(formData.get("authProtocol") ?? "sha256");
  const authSecret = String(formData.get("authSecret") ?? "");
  const privacyProtocol = String(formData.get("privacyProtocol") ?? "aes");
  const privacySecret = String(formData.get("privacySecret") ?? "");
  const interval = Number(formData.get("pollIntervalSeconds") ?? 60);
  if (!name || name.length > 150 || isIP(address) === 0)
    redirect("/dashboard/devices/new?error=address");
  if (!(deviceTypes as readonly string[]).includes(type))
    redirect("/dashboard/devices/new?error=type");
  if (!Number.isInteger(interval) || interval < 15 || interval > 3600)
    redirect("/dashboard/devices/new?error=interval");
  if (
    enabled &&
    snmpHost &&
    !isIP(snmpHost) &&
    (snmpHost.length > 253 ||
      !snmpHost
        .replace(/\.$/, "")
        .split(".")
        .every((label) => dnsLabel.test(label)))
  )
    redirect("/dashboard/devices/new?error=snmp-host");
  if (enabled && (!Number.isInteger(snmpPort) || snmpPort < 1 || snmpPort > 65_535))
    redirect("/dashboard/devices/new?error=snmp-port");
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
    redirect("/dashboard/devices/new?error=snmp-credentials");
  const key = enabled ? credentialKeyFromEnvironment() : null;
  const authEncrypted = key ? encryptSecret(authSecret, key) : null;
  const privacyEncrypted =
    key && security === "authPriv" ? encryptSecret(privacySecret, key) : null;
  try {
    await getPool().query(
      `INSERT INTO devices (name, hostname, ip_address, device_type, snmp_enabled,
        snmp_username, snmp_security_level, snmp_auth_protocol, snmp_privacy_protocol,
        snmp_auth_secret_encrypted, snmp_privacy_secret_encrypted, poll_interval_seconds,
        snmp_host, snmp_port)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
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
        enabled ? snmpHost || null : null,
        enabled ? snmpPort : 161,
      ],
    );
  } catch (error) {
    const code = postgresErrorCode(error);
    if (code === "23505") redirect("/dashboard/devices/new?error=duplicate");
    console.error("Device registration could not be saved.", { code });
    redirect("/dashboard/devices/new?error=save");
  }
  redirect("/dashboard/devices");
}
