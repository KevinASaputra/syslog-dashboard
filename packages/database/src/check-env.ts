import { databaseConnection } from "./config.js";

databaseConnection();
console.info(
  "[database] Configuration loaded from",
  process.env.DATABASE_URL?.trim() ? "DATABASE_URL" : "POSTGRES_*",
);
