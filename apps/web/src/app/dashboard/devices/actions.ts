"use server";

import { can } from "@syslog/core/auth";
import { credentialKeyFromEnvironment, encryptSecret } from "@syslog/core/credentials";
import { postgresErrorCode } from "@syslog/database/pool";
import { notFound, redirect } from "next/navigation";
import { getDeviceSettings } from "@/features/devices/queries";
import { isDeviceId, parseDeviceSettings } from "@/features/devices/settings";
import { requireUser } from "@/lib/auth/require-permission";
import { getPool } from "@/lib/db";

type ParsedSettings = Exclude<ReturnType<typeof parseDeviceSettings>, string>;

function deviceColumns(settings: ParsedSettings) {
  return {
    name: settings.name,
    hostname: settings.hostname,
    ip_address: settings.address,
    device_type: settings.type,
    snmp_enabled: settings.enabled,
    snmp_username: settings.username,
    snmp_security_level: settings.security,
    snmp_auth_protocol: settings.authProtocol,
    snmp_privacy_protocol: settings.privacyProtocol,
    poll_interval_seconds: settings.interval,
    snmp_host: settings.host,
    snmp_port: settings.port,
    snmp_version: settings.version,
  };
}

function encryptedChanges(settings: ParsedSettings, clearOld: boolean) {
  const columns: Record<string, string | null> = {};
  const secrets = {
    snmp_community_encrypted: settings.community,
    snmp_auth_secret_encrypted: settings.authSecret,
    snmp_privacy_secret_encrypted: settings.privacySecret,
  };
  const key = Object.values(secrets).some(Boolean) ? credentialKeyFromEnvironment() : null;
  for (const [column, value] of Object.entries(secrets)) {
    if (key && value) columns[column] = encryptSecret(value, key);
    else if (clearOld) columns[column] = null;
  }
  return columns;
}

function saveError(error: unknown, editPath: string): never {
  const code = postgresErrorCode(error);
  if (code === "23505") redirect(`${editPath}?error=duplicate`);
  console.error("Device settings could not be saved.", { code });
  redirect(`${editPath}?error=save`);
}

export async function createDevice(formData: FormData): Promise<void> {
  const path = "/dashboard/devices/new";
  const user = await requireUser();
  if (!can(user.role, "devices:write")) redirect(path);
  const settings = parseDeviceSettings(formData);
  if (typeof settings === "string") redirect(`${path}?error=${settings}`);

  try {
    const columns = { ...deviceColumns(settings), ...encryptedChanges(settings, false) };
    const values = Object.values(columns);
    await getPool().query(
      `INSERT INTO devices (${Object.keys(columns).join(",")})
      VALUES (${values.map((_, index) => `$${index + 1}`).join(",")})`,
      values,
    );
  } catch (error) {
    saveError(error, path);
  }
  redirect("/dashboard/devices");
}

export async function updateDevice(id: string, formData: FormData): Promise<void> {
  const user = await requireUser();
  if (!can(user.role, "devices:write")) redirect("/dashboard/devices");
  if (!isDeviceId(id)) notFound();

  const path = `/dashboard/devices/${id}/edit`;
  const current = await getDeviceSettings(id);
  if (!current) notFound();
  if (current.revision !== formData.get("revision")) redirect(`${path}?error=changed`);

  const settings = parseDeviceSettings(formData, current);
  if (typeof settings === "string") {
    const version = formData.get("snmpVersion") === "v3" ? "v3" : "v2c";
    redirect(`${path}?error=${settings}&version=${version}`);
  }

  let saved = false;
  try {
    const columns = deviceColumns(settings);
    const switchedVersion = current.snmp_version !== settings.version;
    const credentials = encryptedChanges(settings, switchedVersion);
    const pollChanged =
      Object.entries(columns).some(
        ([column, value]) =>
          column !== "name" &&
          column !== "hostname" &&
          column !== "device_type" &&
          current[column as keyof typeof columns] !== value,
      ) || Object.keys(credentials).length > 0;
    const values = { ...columns, ...credentials };
    const assignments = Object.keys(values).map((column, index) => `${column}=$${index + 3}`);
    if (pollChanged)
      assignments.push(
        "next_poll_at=clock_timestamp()",
        "poll_failure_count=0",
        "poll_failure_code=NULL",
      );
    const result = await getPool().query(
      `UPDATE devices SET ${assignments.join(",")},
        updated_at=greatest(clock_timestamp(), updated_at + interval '1 microsecond')
      WHERE id=$1 AND updated_at=$2::timestamptz`,
      [id, current.revision, ...Object.values(values)],
    );
    saved = result.rowCount === 1;
  } catch (error) {
    saveError(error, path);
  }
  if (!saved) redirect(`${path}?error=changed`);
  redirect(`/dashboard/devices/${id}`);
}
