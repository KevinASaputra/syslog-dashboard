import { parsePagination } from "../../lib/pagination";

export interface LogRow {
  id: string;
  source_ip: string;
  hostname: string | null;
  severity: number | null;
  application: string | null;
  message: string;
  received_at: string;
}

const timestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const idPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/;

export function encodeLogCursor(row: Pick<LogRow, "received_at" | "id">): string {
  return Buffer.from(`${row.received_at}|${row.id}`).toString("base64url");
}

function decodeCursor(value: string | null): [string, string] | null {
  if (!value || value.length > 100 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const fields = Buffer.from(value, "base64url").toString("ascii").split("|");
  if (fields.length !== 2) return null;
  const [timestamp, id] = fields;
  if (!timestampPattern.test(timestamp) || !idPattern.test(id) || timestamp.startsWith("0000"))
    return null;
  const date = new Date(timestamp);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 23) !== timestamp.slice(0, 23)
  )
    return null;
  return [timestamp, id];
}

export function logPageQuery(params: URLSearchParams) {
  const { pageSize } = parsePagination(params);
  const predicates: string[] = [];
  const values: Array<string | number> = [];
  const severity = params.get("severity");
  if (severity !== null && /^[0-7]$/.test(severity)) {
    values.push(Number(severity));
    predicates.push(`l.severity=$${values.length}`);
  }
  const source = (params.get("source") ?? "").trim().slice(0, 100);
  if (source) {
    values.push(`%${source.replace(/[\\%_]/g, "\\$&")}%`);
    predicates.push(
      `(l.source_ip::text ILIKE $${values.length} OR l.hostname ILIKE $${values.length})`,
    );
  }
  const older = decodeCursor(params.get("older"));
  const cursor = older ?? decodeCursor(params.get("newer"));
  const ascending = !older && cursor !== null;
  if (cursor) {
    values.push(...cursor);
    predicates.push(
      `(l.received_at,l.id) ${ascending ? ">" : "<"} ($${values.length - 1}::timestamptz,$${values.length}::uuid)`,
    );
  }
  values.push(pageSize + 1);
  const order = ascending ? "ASC" : "DESC";
  const filter = predicates.length ? `WHERE ${predicates.join(" AND ")}` : "";
  const text = `WITH page_keys AS MATERIALIZED (
      SELECT l.id,l.received_at FROM logs l ${filter}
      ORDER BY l.received_at ${order},l.id ${order} LIMIT $${values.length}
    )
    SELECT l.id,l.source_ip,l.hostname,l.severity,l.application,l.message,
      to_char(p.received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS received_at
    FROM page_keys p JOIN logs l ON l.id=p.id
    ORDER BY p.received_at ${order},p.id ${order}`;
  return { text, values, pageSize, ascending, hasCursor: cursor !== null };
}

export function logPage(rows: LogRow[], query: ReturnType<typeof logPageQuery>) {
  const hasExtra = rows.length > query.pageSize;
  const items = rows.slice(0, query.pageSize);
  if (query.ascending) items.reverse();
  const first = items[0];
  const last = items.at(-1);
  return {
    items,
    hasCursor: query.hasCursor,
    newer: first && (query.ascending ? hasExtra : query.hasCursor) ? encodeLogCursor(first) : null,
    older: last && (query.ascending || hasExtra) ? encodeLogCursor(last) : null,
  };
}
