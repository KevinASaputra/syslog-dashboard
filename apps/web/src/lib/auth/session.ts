import "server-only";

import type { Role } from "@syslog/core/auth";
import { cookies } from "next/headers";
import { getPool } from "@/lib/db";
import { createSessionToken, hashSessionToken } from "./session-utils";

const COOKIE_NAME = "syslog_shadow_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;

export interface SessionUser {
  id: string;
  username: string;
  role: Role;
}

export async function createSession(userId: string): Promise<void> {
  const token = createSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await getPool().query("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES ($1,$2,$3)", [
    hashSessionToken(token),
    userId,
    expiresAt,
  ]);
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  const { rows } = await getPool().query(
    "SELECT u.id, u.username, u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at > now() AND u.active=true LIMIT 1",
    [hashSessionToken(token)],
  );
  return (rows[0] as SessionUser | undefined) ?? null;
}

export async function revokeCurrentSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAME)?.value;
  if (token)
    await getPool().query(
      "UPDATE sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL",
      [hashSessionToken(token)],
    );
  jar.delete(COOKIE_NAME);
}
