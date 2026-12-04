import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createPgPool, postgresErrorCode } from "./pool.js";

async function applyMigrations(): Promise<void> {
  const pool = createPgPool("migrate", { max: 1 });
  try {
    const client = await pool.connect();
    try {
      // Serialize migration runners against this database, including host invocations.
      await client.query("SELECT pg_advisory_lock($1, $2)", [20261127, 1]);
      await migrate(drizzle(client), { migrationsFolder: resolve("drizzle") });
    } finally {
      // Closing the session also releases its advisory lock on failure.
      client.release(true);
    }
  } finally {
    await pool.end();
  }
}

applyMigrations().then(
  () => console.info("[migrate] PostgreSQL schema is up to date"),
  (error: unknown) => {
    console.error(`[migrate] PostgreSQL migration failed (${postgresErrorCode(error)})`);
    process.exitCode = 1;
  },
);
