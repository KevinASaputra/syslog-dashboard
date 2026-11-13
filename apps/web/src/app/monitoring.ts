import "server-only";

import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 3000,
});

export interface DashboardData {
  summary: { total: number; up: number; down: number };
  devices: Record<string, unknown>[];
  logs: Record<string, unknown>[];
}

export async function getDashboardData(): Promise<DashboardData> {
  const [summary, devices, logs] = await Promise.all([
    pool.query(
      "SELECT count(*)::int AS total, count(*) FILTER (WHERE status='up')::int AS up, count(*) FILTER (WHERE status='down')::int AS down FROM devices",
    ),
    pool.query(
      "SELECT id,name,ip_address,device_type,status,last_poll_at,last_log_at FROM devices ORDER BY name LIMIT 100",
    ),
    pool.query(
      "SELECT id,source_ip,severity,message,received_at FROM logs ORDER BY received_at DESC LIMIT 12",
    ),
  ]);
  return {
    summary: summary.rows[0] ?? { total: 0, up: 0, down: 0 },
    devices: devices.rows,
    logs: logs.rows,
  };
}
