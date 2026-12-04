import { describe, expect, test } from "bun:test";

import { credentialKeyFromEnvironment, decryptSecret, encryptSecret } from "./credentials.js";

const key = Buffer.alloc(32, 7);

describe("SNMP credential encryption", () => {
  test("round-trips secrets and rejects modified ciphertext", () => {
    const encrypted = encryptSecret("private-secret", key);
    expect(decryptSecret(encrypted, key)).toBe("private-secret");
    expect(() => decryptSecret(`${encrypted.slice(0, -2)}xx`, key)).toThrow();
  });

  test("reads the same key from Base64 and Base64URL used by existing installations", () => {
    const expected = Buffer.alloc(32, 251);
    const base64 = expected.toString("base64");
    const base64url = expected.toString("base64url");
    for (const value of [base64, base64.slice(0, -1), base64url, `${base64url}=`]) {
      expect(credentialKeyFromEnvironment({ SNMP_CREDENTIAL_KEY: value })).toEqual(expected);
    }
  });

  test("rejects missing, short, malformed and noncanonical keys", () => {
    expect(() => credentialKeyFromEnvironment({})).toThrow("SNMP_CREDENTIAL_KEY is required");
    const base64 = key.toString("base64");
    for (const value of [base64.slice(4), `!${base64.slice(1)}`, `${base64.slice(0, -2)}B=`]) {
      expect(() => credentialKeyFromEnvironment({ SNMP_CREDENTIAL_KEY: value })).toThrow(
        "SNMP_CREDENTIAL_KEY must encode 32 bytes",
      );
    }
  });
});
