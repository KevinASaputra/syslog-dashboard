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
