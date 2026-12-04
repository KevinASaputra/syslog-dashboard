import "server-only";
import { createPgPool } from "@syslog/database/pool";

let pool: ReturnType<typeof createPgPool> | undefined;

export function getPool() {
  pool ??= createPgPool("web", { connectionTimeoutMillis: 3_000 });
  return pool;
}
