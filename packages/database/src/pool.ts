import { databaseConnection } from "@syslog/database/config";
import { Pool, type PoolConfig } from "pg";

function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object" || !("code" in error)) return undefined;
  const { code } = error;
  return typeof code === "string" && /^[A-Z0-9_]{1,30}$/.test(code) ? code : undefined;
}

export function postgresErrorCode(error: unknown): string {
  const cause = error instanceof Error ? error.cause : undefined;
  return errorCode(error) ?? errorCode(cause) ?? "UNKNOWN";
}

export function createPgPool(
  service: string,
  options: Pick<
    PoolConfig,
    | "max"
    | "connectionTimeoutMillis"
    | "statement_timeout"
    | "query_timeout"
    | "idle_in_transaction_session_timeout"
  > = {},
): Pool {
  const pool = new Pool({
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    ...options,
    ...databaseConnection(),
  });
  pool.on("error", (error) => {
    if (service === "poller" || service === "collector") {
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: "error",
          service,
          event: "idle_database_error",
          code: postgresErrorCode(error),
        }),
      );
      return;
    }
    console.error(`[${service}] Idle PostgreSQL connection failed (${postgresErrorCode(error)})`);
  });
  return pool;
}
