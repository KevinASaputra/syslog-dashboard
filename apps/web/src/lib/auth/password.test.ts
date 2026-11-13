import { describe, expect, test } from "bun:test";
import { hashPassword, verifyPassword } from "./password";

describe("password hashing", () => {
  test("verifies correct password and rejects mismatch", async () => {
    const encoded = await hashPassword("correct horse battery staple");
    expect(await verifyPassword("correct horse battery staple", encoded)).toBe(true);
    expect(await verifyPassword("wrong password", encoded)).toBe(false);
    expect(encoded).not.toContain("correct horse battery staple");
  });

  test("uses unique salts", async () => {
    const first = await hashPassword("same password");
    const second = await hashPassword("same password");
    expect(first).not.toBe(second);
    expect(await verifyPassword("same password", second)).toBe(true);
  });

  test("rejects malformed encoded hashes", async () => {
    expect(await verifyPassword("password", "invalid")).toBe(false);
  });
});
