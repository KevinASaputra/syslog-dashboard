import "server-only";
import { getPool } from "@/lib/db";
import { type Pagination, parsePagination } from "@/lib/pagination";

export interface LogRow {
  id: string;
  source_ip: string;
  hostname: string | null;
  severity: number | null;
  application: string | null;
  message: string;
  received_at: string;
}

export interface Page<T> extends Pagination {
  items: T[];
  total: number;
  pageCount: number;
}

export async function listLogs(params: URLSearchParams): Promise<Page<LogRow>> {
  const { page, pageSize } = parsePagination(params);
  const rawSeverity = params.get("severity");
  const severity = rawSeverity !== null && /^[0-7]$/.test(rawSeverity) ? Number(rawSeverity) : null;
  const source = (params.get("source") ?? "").trim().slice(0, 100);
  const predicates: string[] = [];
  const values: Array<string | number> = [];
  if (severity !== null) {
    values.push(severity);
    predicates.push(`severity=$${values.length}`);
  }
  if (source) {
    values.push(`%${source.replace(/[\\%_]/g, "\\$&")}%`);
    predicates.push(
      `(source_ip::text ILIKE $${values.length} OR hostname ILIKE $${values.length})`,
    );
  }
  const filter = predicates.length ? `WHERE ${predicates.join(" AND ")}` : "";
  const [count, rows] = await Promise.all([
    getPool().query(`SELECT count(*)::int AS total FROM logs ${filter}`, values),
    getPool().query(
      `SELECT id,source_ip,hostname,severity,application,message,received_at FROM logs ${filter} ORDER BY received_at DESC,id DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, pageSize, (page - 1) * pageSize],
    ),
  ]);
  const total = Number(count.rows[0]?.total ?? 0);
  return { items: rows.rows, total, page, pageSize, pageCount: Math.ceil(total / pageSize) };
}
