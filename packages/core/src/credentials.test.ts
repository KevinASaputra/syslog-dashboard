import { describe, expect, test } from "bun:test";

import { decryptSecret, encryptSecret } from "./credentials.js";

const key = Buffer.alloc(32, 7);

describe("SNMP credential encryption", () => {
  test("round-trips secrets and rejects modified ciphertext", () => {
    const encrypted = encryptSecret("private-secret", key);
    expect(decryptSecret(encrypted, key)).toBe("private-secret");
    expect(() => decryptSecret(`${encrypted.slice(0, -2)}xx`, key)).toThrow();
  });
});
