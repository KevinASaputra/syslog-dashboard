"use server";

import { redirect } from "next/navigation";
import { verifyPassword } from "@/lib/auth/password";
import { createSession, revokeCurrentSession } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
export async function login(
  _previousState: { error: string },
  formData: FormData,
): Promise<{ error: string } | never> {
  const username = String(formData.get("username") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!username || !password || username.length > 80 || password.length > 1024)
    return { error: "Username or password is incorrect." };
  const { rows } = await getPool().query(
    "SELECT id,password_hash FROM users WHERE username=$1 AND active=true LIMIT 1",
    [username],
  );
  const user = rows[0] as { id: string; password_hash: string } | undefined;
  const valid = user ? await verifyPassword(password, user.password_hash) : false;
  if (!user || !valid) return { error: "Username or password is incorrect." };
  await createSession(user.id);
  redirect("/dashboard");
}

export async function logout(): Promise<never> {
  await revokeCurrentSession();
  redirect("/login");
}
