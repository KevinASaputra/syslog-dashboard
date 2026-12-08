import "server-only";
import { getPool } from "@/lib/db";
import { type Pagination, parsePagination } from "@/lib/pagination";
import type { DeviceSettings, SnmpVersion } from "./settings";

export interface DeviceRow {
  id: string;
  name: string;
  ip_address: string;
  device_type: string;
  snmp_enabled: boolean;
  snmp_version: SnmpVersion;
  status: string;
  last_poll_at: string | null;
  created_at: string;
}

export interface Page<T> extends Pagination {
  items: T[];
  total: number;
  pageCount: number;
}

export async function listDevices(params: URLSearchParams): Promise<Page<DeviceRow>> {
  const { page, pageSize } = parsePagination(params);
  const search = (params.get("search") ?? "").trim().slice(0, 100);
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const filter = search
    ? "WHERE name ILIKE $1 OR hostname ILIKE $1 OR ip_address::text ILIKE $1"
    : "";
  const values = search ? [pattern] : [];
  const [count, rows] = await Promise.all([
    getPool().query(`SELECT count(*)::int AS total FROM devices ${filter}`, values),
    getPool().query<DeviceRow>(
      `SELECT id,name,ip_address,device_type,status,snmp_enabled,snmp_version,last_poll_at,created_at
      FROM devices ${filter} ORDER BY created_at DESC,id DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, pageSize, (page - 1) * pageSize],
    ),
  ]);
  const total = Number(count.rows[0]?.total ?? 0);
  return { items: rows.rows, total, page, pageSize, pageCount: Math.ceil(total / pageSize) };
}

interface DeviceDetails {
  name: string;
  hostname: string | null;
  ip_address: string;
  device_type: string;
  status: string;
  vendor: string | null;
  model: string | null;
  sys_description: string | null;
  snmp_enabled: boolean;
  snmp_version: DeviceRow["snmp_version"];
  last_poll_at: Date | null;
}

export async function getDeviceSettings(id: string): Promise<DeviceSettings | undefined> {
  const { rows } = await getPool().query<DeviceSettings>(
    `SELECT d.name, host(d.ip_address) AS ip_address, d.hostname, d.device_type, d.snmp_enabled,
      d.snmp_host, d.snmp_port, d.snmp_version, d.poll_interval_seconds, d.snmp_username,
      d.snmp_security_level, d.snmp_auth_protocol, d.snmp_privacy_protocol, d.updated_at::text AS revision,
      p.has_community, p.has_auth_secret, p.has_privacy_secret
    FROM devices d JOIN device_credential_presence p ON p.id=d.id WHERE d.id=$1`,
    [id],
  );
  return rows[0];
}

interface InterfaceSample {
  id: string;
  if_index: string;
  name: string | null;
  description: string | null;
  admin_up: boolean | null;
  oper_up: boolean | null;
  oper_status: string | null;
  sampled_at: Date | null;
  in_octets: string | null;
  out_octets: string | null;
  in_bytes_per_second: number | null;
  out_bytes_per_second: number | null;
}

interface DiskSample {
  index: number;
  name: string | null;
  totalBytes: string;
  usedBytes: string;
}

interface SystemSample {
  id: string;
  sampled_at: Date;
  uptime_ticks: string | null;
  host_uptime_ticks: string | null;
  cpu_percent: number | null;
  memory_total_bytes: string | null;
  memory_used_bytes: string | null;
  disks: DiskSample[] | null;
  partial: boolean | null;
}

interface ReachabilityEvent {
  id: string;
  previous_status: string | null;
  current_status: string;
  occurred_at: Date;
}

export async function getDeviceDetails(id: string) {
  const pool = getPool();
  const [devices, interfaces, system, events] = await Promise.all([
    pool.query<DeviceDetails>(
      `SELECT name, hostname, host(ip_address) AS ip_address, device_type, status, vendor,
        model, sys_description, snmp_enabled, snmp_version, last_poll_at FROM devices WHERE id=$1`,
      [id],
    ),
    pool.query<InterfaceSample>(
      `SELECT i.id, i.if_index::text, i.name, i.description, i.admin_up, i.oper_up,
        s.oper_status, s.sampled_at, s.in_octets, s.out_octets, s.in_bytes_per_second,
        s.out_bytes_per_second
      FROM interfaces i
      LEFT JOIN LATERAL (
        SELECT oper_status, sampled_at, in_octets, out_octets, in_bytes_per_second, out_bytes_per_second
        FROM poll_samples WHERE interface_id=i.id ORDER BY sampled_at DESC, id DESC LIMIT 1
      ) s ON true
      WHERE i.device_id=$1 ORDER BY i.if_index`,
      [id],
    ),
    pool.query<SystemSample>(
      `SELECT id, sampled_at, uptime_ticks, host_uptime_ticks, cpu_percent,
        memory_total_bytes, memory_used_bytes, disks, partial
      FROM poll_samples WHERE device_id=$1 AND interface_id IS NULL
      ORDER BY sampled_at DESC, id DESC LIMIT 20`,
      [id],
    ),
    pool.query<ReachabilityEvent>(
      `SELECT id, previous_status, current_status, occurred_at FROM device_events
      WHERE device_id=$1 ORDER BY occurred_at DESC, id DESC LIMIT 20`,
      [id],
    ),
  ]);
  return {
    device: devices.rows[0],
    interfaces: interfaces.rows,
    system: system.rows,
    events: events.rows,
  };
}
