import "server-only";
import { getPool } from "@/lib/db";

export interface DashboardData {
  summary: { total: number; up: number; down: number };
  devices: Array<{
    id: string;
    name: string;
    ip_address: string;
    device_type: string;
    status: string;
    last_poll_at: string | null;
  }>;
  logs: Array<{
    id: string;
    source_ip: string;
    severity: number | null;
    message: string;
    received_at: string;
  }>;
}

export async function getDashboardData(): Promise<DashboardData> {
  const [summary, devices, logs] = await Promise.all([
    getPool().query(
      "SELECT count(*)::int AS total, count(*) FILTER (WHERE status='up')::int AS up, count(*) FILTER (WHERE status='down')::int AS down FROM devices",
    ),
    getPool().query(
      "SELECT id,name,ip_address,device_type,status,last_poll_at FROM devices ORDER BY name,id LIMIT 8",
    ),
    getPool().query(
      "SELECT id,source_ip,severity,message,received_at FROM logs ORDER BY received_at DESC,id DESC LIMIT 8",
    ),
  ]);
  return {
    summary: summary.rows[0] ?? { total: 0, up: 0, down: 0 },
    devices: devices.rows,
    logs: logs.rows,
  };
}
