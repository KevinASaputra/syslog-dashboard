import assert from "node:assert/strict";
import { test } from "node:test";
import { databaseConnection } from "./config.js";

test("DATABASE_URL takes precedence over individual PostgreSQL settings", () => {
  const connectionString =
    "postgresql://user:encoded%25value@localhost:5444/database?sslmode=require";
  assert.deepEqual(databaseConnection({ DATABASE_URL: connectionString, POSTGRES_PORT: "bad" }), {
    connectionString,
  });
});

test("preserves literal values in the POSTGRES_* fallback", () => {
  assert.deepEqual(
    databaseConnection({
      DATABASE_URL: "",
      POSTGRES_DB: "legacy/database",
      POSTGRES_USER: "local@user",
      POSTGRES_PASSWORD: "literal%40:$value",
      POSTGRES_HOST: "[::1]",
    }),
    {
      database: "legacy/database",
      user: "local@user",
      password: "literal%40:$value",
      host: "::1",
      port: 5432,
    },
  );
});

test("rejects malformed URLs and invalid PostgreSQL port values", () => {
  assert.throws(
    () => databaseConnection({ DATABASE_URL: "postgres://user:malformed%zz@localhost/db" }),
    { message: "DATABASE_URL must be a valid PostgreSQL URL" },
  );
  assert.throws(
    () =>
      databaseConnection({
        POSTGRES_DB: "database",
        POSTGRES_USER: "user",
        POSTGRES_PASSWORD: "fixture",
        POSTGRES_PORT: "65536",
      }),
    { message: "POSTGRES_PORT must be an integer from 1 to 65535" },
  );
});
