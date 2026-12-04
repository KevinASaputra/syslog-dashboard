import { defineConfig } from "drizzle-kit";
import { databaseConnection } from "./src/config.js";

const connection = databaseConnection();

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dbCredentials:
    connection.connectionString === undefined ? connection : { url: connection.connectionString },
  strict: true,
  verbose: true,
});
