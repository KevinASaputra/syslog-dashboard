import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";

function validateKey(key: Buffer): void {
  if (key.length !== 32) throw new Error("SNMP_CREDENTIAL_KEY must be 32 bytes");
}

export function encryptSecret(plaintext: string, key: Buffer): string {
  validateKey(key);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [
    VERSION,
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptSecret(ciphertext: string, key: Buffer): string {
  validateKey(key);
  const [version, ivText, tagText, dataText] = ciphertext.split(".");
  if (version !== VERSION || !ivText || !tagText || dataText === undefined)
    throw new Error("Invalid encrypted secret");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataText, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function credentialKeyFromEnvironment(): Buffer {
  const value = process.env.SNMP_CREDENTIAL_KEY;
  if (!value) throw new Error("SNMP_CREDENTIAL_KEY is required");
  const key = Buffer.from(value, "base64");
  validateKey(key);
  return key;
}
