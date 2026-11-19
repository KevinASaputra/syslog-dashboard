import "server-only";
import { getPool } from "@/lib/db";
import { type Pagination, parsePagination } from "@/lib/pagination";

export interface DeviceRow {
  id: string;
  name: string;
  ip_address: string;
  device_type: string;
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
    getPool().query(
      `SELECT id,name,ip_address,device_type,status,last_poll_at,created_at FROM devices ${filter} ORDER BY created_at DESC,id DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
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
  last_poll_at: Date | null;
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
        model, sys_description, snmp_enabled, last_poll_at FROM devices WHERE id=$1`,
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
