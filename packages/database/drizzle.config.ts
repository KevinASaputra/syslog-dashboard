import { defineConfig } from "drizzle-kit";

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

console.info("[drizzle] Database configuration", {
  username: databaseUser,
  hostname: databaseHost,
  port: databasePort,
  database: databaseName,
  passwordLength: databasePassword.length,
});

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dbCredentials: {
    url: databaseUrl.toString(),
  },
  strict: true,
  verbose: true,
});
