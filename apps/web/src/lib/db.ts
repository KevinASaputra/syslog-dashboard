import "server-only";
import { Pool } from "pg";

let pool: Pool | undefined;

export function getPool(): Pool {
  if (pool) return pool;
  const name = process.env.POSTGRES_DB;
  const user = process.env.POSTGRES_USER;
  const password = process.env.POSTGRES_PASSWORD;
  if (!name || !user || !password) throw new Error("PostgreSQL environment is incomplete");
  const url = new URL("postgresql://localhost");
  url.username = user;
  url.password = password;
  url.hostname = process.env.POSTGRES_HOST ?? "127.0.0.1";
  url.port = process.env.POSTGRES_PORT ?? "5432";
  url.pathname = name;
  pool = new Pool({ connectionString: url.toString(), max: 10, connectionTimeoutMillis: 3000 });
  return pool;
}
