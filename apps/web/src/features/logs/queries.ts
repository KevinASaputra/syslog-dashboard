import "server-only";
import { getPool } from "@/lib/db";
import { type LogRow, logPage, logPageQuery } from "./pagination";

export async function listLogs(params: URLSearchParams) {
  const query = logPageQuery(params);
  const { rows } = await getPool().query<LogRow>(query.text, query.values);
  return logPage(rows, query);
}
