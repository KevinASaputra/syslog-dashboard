import { timingSafeEqual } from "node:crypto";
import { decryptSecret, encryptSecret } from "@syslog/core/credentials";
import type { Pool, PoolClient } from "pg";

const batchSize = 200;
const ciphertextFormat = /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]*$/;
const columns = [
  "snmp_community_encrypted",
  "snmp_auth_secret_encrypted",
  "snmp_privacy_secret_encrypted",
] as const;
type CredentialColumn = (typeof columns)[number];
type CredentialRow = Record<CredentialColumn, string | null> & { id: string };
type RotationMode = "dry-run" | "apply";
type RotationErrorCode =
  | "invalid_keys"
  | "database_mismatch"
  | "old_key_check_failed"
  | "verification_failed";

export class CredentialRotationError extends Error {
  constructor(readonly code: RotationErrorCode) {
    super(code);
    this.name = "CredentialRotationError";
  }
}

export function validateRotationKeys(oldKey: Buffer, newKey: Buffer): void {
  if (oldKey.length !== 32 || newKey.length !== 32 || timingSafeEqual(oldKey, newKey))
    throw new CredentialRotationError("invalid_keys");
}

async function* credentialRows(client: PoolClient): AsyncGenerator<CredentialRow> {
  let after: string | null = null;
  for (;;) {
    const { rows }: { rows: CredentialRow[] } = await client.query<CredentialRow>(
      `SELECT id, ${columns.join(", ")} FROM public.devices
      WHERE ($1::uuid IS NULL OR id > $1)
        AND (${columns.map((column) => `${column} IS NOT NULL`).join(" OR ")})
      ORDER BY id LIMIT $2`,
      [after, batchSize],
    );
    for (const row of rows) {
      yield row;
      after = row.id;
    }
    if (rows.length < batchSize) return;
  }
}

function checkedDecryption(ciphertext: string, key: Buffer, code: RotationErrorCode): string {
  try {
    if (!ciphertextFormat.test(ciphertext) || ciphertext !== ciphertext.trim()) throw new Error();
    return decryptSecret(ciphertext, key);
  } catch {
    throw new CredentialRotationError(code);
  }
}

async function verifyRows(client: PoolClient, key: Buffer, code: RotationErrorCode) {
  let devices = 0;
  let credentials = 0;
  for await (const row of credentialRows(client)) {
    devices++;
    for (const column of columns) {
      const ciphertext = row[column];
      if (ciphertext === null) continue;
      checkedDecryption(ciphertext, key, code);
      credentials++;
    }
  }
  return { devices, credentials };
}

async function rewriteRow(client: PoolClient, row: CredentialRow, oldKey: Buffer, newKey: Buffer) {
  const secrets = columns.map((column) => {
    const ciphertext = row[column];
    return ciphertext === null
      ? null
      : checkedDecryption(ciphertext, oldKey, "old_key_check_failed");
  });
  const replacement = secrets.map((secret) =>
    secret === null ? null : encryptSecret(secret, newKey),
  );
  const {
    rows: [stored],
  } = await client.query<CredentialRow>(
    `UPDATE public.devices SET ${columns.map((column, i) => `${column}=$${i + 2}`).join(", ")}
      WHERE id=$1 RETURNING ${columns.join(", ")}`,
    [row.id, ...replacement],
  );
  for (const [i, column] of columns.entries()) {
    const ciphertext = stored?.[column];
    if (
      ciphertext === undefined ||
      ciphertext !== replacement[i] ||
      (ciphertext !== null &&
        checkedDecryption(ciphertext, newKey, "verification_failed") !== secrets[i])
    )
      throw new CredentialRotationError("verification_failed");
  }
}

export async function rotateCredentials(
  pool: Pool,
  {
    oldKey,
    newKey,
    mode,
    database,
  }: { oldKey: Buffer; newKey: Buffer; mode: RotationMode; database: string },
) {
  validateRotationKeys(oldKey, newKey);
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query(
      mode === "apply" ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
    );
    const {
      rows: [target],
    } = await client.query<{ name: string }>("SELECT current_database() AS name");
    if (target?.name !== database) throw new CredentialRotationError("database_mismatch");
    if (mode === "apply") {
      await client.query("SET LOCAL lock_timeout='5s'");
      await client.query("LOCK TABLE public.devices IN SHARE ROW EXCLUSIVE MODE");
    }
    const before = await verifyRows(client, oldKey, "old_key_check_failed");
    if (mode === "apply") {
      for await (const row of credentialRows(client)) await rewriteRow(client, row, oldKey, newKey);
      const after = await verifyRows(client, newKey, "verification_failed");
      if (before.devices !== after.devices || before.credentials !== after.credentials)
        throw new CredentialRotationError("verification_failed");
    }
    await client.query("COMMIT");
    return before;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
