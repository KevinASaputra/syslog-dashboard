import { describe, expect, test } from "bun:test";
import { createSessionToken, hashSessionToken, isSessionValid } from "./session-utils";

describe("session token behavior", () => {
  test("returns an opaque random token and only stores its digest", () => {
    const token = createSessionToken();
    expect(token).not.toBe(createSessionToken());
    expect(hashSessionToken(token)).not.toBe(token);
    expect(hashSessionToken(token)).toHaveLength(64);
  });

  test("rejects expired or revoked sessions", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    expect(
      isSessionValid({ expiresAt: new Date("2026-01-02T00:00:00Z"), revokedAt: null }, now),
    ).toBe(true);
    expect(isSessionValid({ expiresAt: now, revokedAt: null }, now)).toBe(false);
    expect(
      isSessionValid({ expiresAt: new Date("2026-01-02T00:00:00Z"), revokedAt: now }, now),
    ).toBe(false);
  });
});
