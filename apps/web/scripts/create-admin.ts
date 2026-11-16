import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { Pool } from "pg";
import { hashPassword } from "../src/lib/auth/password";

function databaseUrl(): string {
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
  return url.toString();
}

const prompt = createInterface({ input: stdin, output: stdout });
const pool = new Pool({ connectionString: databaseUrl(), max: 1, connectionTimeoutMillis: 3000 });
try {
  const username = (await prompt.question("Admin username: ")).trim().toLowerCase();
  const password = await prompt.question("Admin password: ");
  if (!/^[a-z0-9._-]{3,80}$/.test(username))
    throw new Error(
      "Username must be 3-80 lowercase letters, digits, dots, underscores, or hyphens",
    );
  if (password.length < 12 || password.length > 1024)
    throw new Error("Password must be 12-1024 characters");
  const hash = await hashPassword(password);
  await pool.query("INSERT INTO users (username,password_hash,role) VALUES ($1,$2,'admin')", [
    username,
    hash,
  ]);
  console.info("Admin account created.");
} finally {
  prompt.close();
  await pool.end();
}
