import { sql } from "drizzle-orm";

import { closeDatabase, database } from "./index.js";
import { postgresErrorCode } from "./pool.js";

try {
  const result = await database.execute(sql`
    SELECT
      current_database() AS database_name,
      current_user AS database_user,
      NOW() AS server_time
  `);

  console.info("[database] Connection successful", result.rows);
} catch (error: unknown) {
  console.error(`[database] Connection failed (${postgresErrorCode(error)})`);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
