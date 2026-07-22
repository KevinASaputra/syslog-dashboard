import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "./schema/index.js";

function createDatabaseUrl(): string {
  const databaseName = process.env.POSTGRES_DB;
  const databaseUser = process.env.POSTGRES_USER;
  const databasePassword = process.env.POSTGRES_PASSWORD;
  const databaseHost = process.env.POSTGRES_HOST ?? "127.0.0.1";
  const databasePort = process.env.POSTGRES_PORT ?? "5432";

  if (!databaseName) {
    throw new Error("POSTGRES_DB is required");
  }

  if (!databaseUser) {
    throw new Error("POSTGRES_USER is required");
  }

  if (!databasePassword) {
    throw new Error("POSTGRES_PASSWORD is required");
  }

  const databaseUrl = new URL("postgresql://localhost");

  databaseUrl.username = databaseUser;
  databaseUrl.password = databasePassword;
  databaseUrl.hostname = databaseHost;
  databaseUrl.port = databasePort;
  databaseUrl.pathname = databaseName;

  return databaseUrl.toString();
}

export const pool = new Pool({
  connectionString: createDatabaseUrl(),
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

export const database = drizzle(pool, {
  schema,
});

export async function closeDatabase(): Promise<void> {
  await pool.end();
}
