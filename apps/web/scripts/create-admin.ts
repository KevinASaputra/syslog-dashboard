import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { createPgPool } from "@syslog/database/pool";
import { hashPassword } from "../src/lib/auth/password";

const pool = createPgPool("admin", { max: 1, connectionTimeoutMillis: 3_000 });
const prompt = createInterface({ input: stdin, output: stdout });
try {
  const username = (await prompt.question("Admin username: ")).trim().toLowerCase();
  const password = await prompt.question("Admin password: ");
  if (!/^[a-z0-9._-]{3,80}$/.test(username))
    throw new Error(
      "Username must be 3-80 lowercase letters, digits, dots, underscores, or hyphens",
    );
  if (password.length < 8 || password.length > 1024)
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
