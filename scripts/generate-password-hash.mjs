import { randomBytes, scryptSync } from "node:crypto";

const password = process.argv[2];

if (!password) {
  console.error("Usage: node scripts/generate-password-hash.mjs <password>");
  process.exit(1);
}

const N = 16384;
const r = 8;
const p = 1;

const salt = randomBytes(16);

const derivedKey = scryptSync(password, salt, 64, {
  N,
  r,
  p,
  maxmem: 64 * 1024 * 1024,
});

const encodedSalt = salt.toString("base64url");
const encodedHash = derivedKey.toString("base64url");

const storedPassword = ["scrypt", N, r, p, encodedSalt, encodedHash].join("$");

console.log(storedPassword);
