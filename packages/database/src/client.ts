import { drizzle } from "drizzle-orm/node-postgres";
import { createPgPool } from "./pool.js";
import * as schema from "./schema/index.js";

export const pool = createPgPool("database");
export const database = drizzle(pool, { schema });

export async function closeDatabase(): Promise<void> {
  await pool.end();
}
