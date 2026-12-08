import { isIP } from "node:net";

export type SnmpVersion = "v2c" | "v3";

export interface DeviceSettings {
  name: string;
  ip_address: string;
  hostname: string | null;
  device_type: string;
  snmp_enabled: boolean;
  snmp_host: string | null;
  snmp_port: number;
  snmp_version: SnmpVersion;
  poll_interval_seconds: number;
  snmp_username: string | null;
  snmp_security_level: string | null;
  snmp_auth_protocol: string | null;
  snmp_privacy_protocol: string | null;
  has_community: boolean;
  has_auth_secret: boolean;
  has_privacy_secret: boolean;
  revision: string;
}

const deviceTypes = ["router", "switch", "firewall", "windows_server", "linux_server", "unknown"];
const authProtocols = ["sha", "sha256", "sha384", "sha512"];
const dnsLabel = /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i;

function secretInput(form: FormData, name: string): string | null {
  const value = form.get(name) ?? "";
  return typeof value === "string" ? value : null;
}

function validSecret(value: string): boolean {
  return value.length >= 8 && value.length <= 1024;
}

export function parseDeviceSettings(form: FormData, current?: DeviceSettings) {
  const name = String(form.get("name") ?? "").trim();
  const address = String(form.get("ipAddress") ?? "").trim();
  const hostname = String(form.get("hostname") ?? "").trim();
  const type = String(form.get("deviceType") ?? "unknown");
  const enabled = form.get("snmpEnabled") === "on";
  const version = form.get("snmpVersion") ?? current?.snmp_version ?? "v2c";
  const host = String(form.get("snmpHost") ?? "").trim();
  const port = Number(String(form.get("snmpPort") ?? "").trim() || "161");
  const interval = Number(form.get("pollIntervalSeconds") ?? 60);

  if (!name || name.length > 150 || !isIP(address) || hostname.length > 255) return "address";
  if (!deviceTypes.includes(type)) return "type";
  if (!Number.isInteger(interval) || interval < 15 || interval > 3600) return "interval";
  if (version !== "v2c" && version !== "v3") return "snmp-version";
  if (
    host &&
    (host.length > 253 ||
      (!isIP(host) &&
        !host
          .replace(/\.$/, "")
          .split(".")
          .every((label) => dnsLabel.test(label))))
  )
    return "snmp-host";
  if (!Number.isInteger(port) || port < 1 || port > 65_535) return "snmp-port";

  const common = {
    name,
    address,
    hostname: hostname || null,
    type,
    enabled,
    host: host || null,
    port,
    interval,
  };
  if (version === "v2c") {
    const community = secretInput(form, "community");
    if (
      community === null ||
      (community !== "" && (!community.trim() || Buffer.byteLength(community, "utf8") > 255)) ||
      (enabled && !community && !(current?.snmp_version === version && current.has_community))
    )
      return "community";
    if (community && form.get("readOnlyCommunity") !== "on") return "community-access";
    return {
      ...common,
      version,
      community,
      username: null,
      security: null,
      authProtocol: null,
      privacyProtocol: null,
      authSecret: "",
      privacySecret: "",
    };
  }

  const username = String(form.get("snmpUsername") ?? "").trim();
  const security = String(form.get("securityLevel") ?? "authPriv");
  const authProtocol = String(form.get("authProtocol") ?? "sha256");
  const privacyProtocol = String(form.get("privacyProtocol") ?? "aes");
  const authSecret = secretInput(form, "authSecret");
  const privacySecret = security === "authPriv" ? secretInput(form, "privacySecret") : "";
  const existing = current?.snmp_version === version ? current : undefined;
  if (authSecret === null || privacySecret === null) return "snmp-credentials";
  const validateCredentials = enabled || Boolean(authSecret || privacySecret);
  const configured = validateCredentials || Boolean(existing?.snmp_username);
  if (
    validateCredentials &&
    (!username ||
      username.length > 150 ||
      (security !== "authPriv" && security !== "authNoPriv") ||
      !authProtocols.includes(authProtocol) ||
      (authSecret ? !validSecret(authSecret) : !existing?.has_auth_secret) ||
      (security === "authPriv" &&
        (privacyProtocol !== "aes" ||
          (privacySecret ? !validSecret(privacySecret) : !existing?.has_privacy_secret))))
  )
    return "snmp-credentials";
  return {
    ...common,
    version,
    community: "",
    username: configured ? username : null,
    security: configured ? security : null,
    authProtocol: configured ? authProtocol : null,
    privacyProtocol: configured && security === "authPriv" ? privacyProtocol : null,
    authSecret,
    privacySecret,
  };
}

export function isDeviceId(value: string): boolean {
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}
