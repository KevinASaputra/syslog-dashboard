"use server";

import { redirect } from "next/navigation";
import { hashPassword } from "@/lib/auth/password";
import { requireUser } from "@/lib/auth/require-permission";
import { getPool } from "@/lib/db";

export async function createUser(formData: FormData): Promise<void> {
  const actor = await requireUser();
  if (actor.role !== "admin") throw new Error("Forbidden");
  const username = String(formData.get("username") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  const role = String(formData.get("role") ?? "");
  if (!/^[a-z0-9._-]{3,80}$/.test(username))
    throw new Error(
      "Username must be 3–80 lowercase letters, digits, dots, underscores, or hyphens.",
    );
  if (password.length < 12 || password.length > 1024)
    throw new Error("Password must contain 12–1024 characters.");
  if (role !== "admin" && role !== "operator" && role !== "viewer")
    throw new Error("Invalid user role.");
  const passwordHash = await hashPassword(password);
  await getPool().query("INSERT INTO users (username,password_hash,role) VALUES ($1,$2,$3)", [
    username,
    passwordHash,
    role,
  ]);
  redirect("/dashboard/users");
}
export async function resetUserPassword(formData: FormData): Promise<void> {
  const actor = await requireUser();
  if (actor.role !== "admin") throw new Error("Forbidden");
  const userId = String(formData.get("userId") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("Invalid user ID.");
  if (password.length < 12 || password.length > 1024)
    throw new Error("Password must contain 12–1024 characters.");
  const passwordHash = await hashPassword(password);
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      "UPDATE users SET password_hash=$2,updated_at=now() WHERE id=$1",
      [userId, passwordHash],
    );
    if (!updated.rowCount) throw new Error("User not found.");
    await client.query(
      "UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",
      [userId],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  redirect("/dashboard/users");
}

export async function updateUser(formData: FormData): Promise<void> {
  const actor = await requireUser();
  if (actor.role !== "admin") throw new Error("Forbidden");
  const userId = String(formData.get("userId") ?? "");
  const role = String(formData.get("role") ?? "");
  const active = formData.get("active") === "true";
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !["admin", "operator", "viewer"].includes(role))
    throw new Error("Invalid user update.");
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const targetResult = await client.query(
      "SELECT id,role,active FROM users WHERE id=$1 FOR UPDATE",
      [userId],
    );
    const target = targetResult.rows[0] as
      | { id: string; role: string; active: boolean }
      | undefined;
    if (!target) throw new Error("User not found.");
    if (target.id === actor.id && (!active || role !== "admin"))
      throw new Error("You cannot deactivate or demote your own account.");
    if (target.role === "admin" && target.active && (role !== "admin" || !active)) {
      const admins = await client.query(
        "SELECT id FROM users WHERE role='admin' AND active=true FOR UPDATE",
      );
      if (admins.rowCount === 1) throw new Error("At least one active administrator must remain.");
    }
    await client.query("UPDATE users SET role=$2,active=$3,updated_at=now() WHERE id=$1", [
      userId,
      role,
      active,
    ]);
    if (!active)
      await client.query(
        "UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",
        [userId],
      );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  redirect("/dashboard/users");
}
