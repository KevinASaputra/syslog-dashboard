import { open } from "node:fs/promises";
import { parseArgs } from "node:util";
import { credentialKeyFromEnvironment } from "@syslog/core/credentials";
import { createPgPool, postgresErrorCode } from "./pool.js";
import {
  CredentialRotationError,
  rotateCredentials,
  validateRotationKeys,
} from "./rotate-credentials.js";

const usage =
  "Usage: bun run db:rotate-snmp-credentials --database NAME --old-key-file PATH --new-key-file PATH [--dry-run | --apply]";

async function readKey(path: string): Promise<Buffer> {
  try {
    const file = await open(path, "r");
    const contents = Buffer.alloc(129);
    try {
      const info = await file.stat();
      if (!info.isFile() || (process.platform !== "win32" && (info.mode & 0o077) !== 0))
        throw new Error();
      const { bytesRead } = await file.read(contents);
      if (bytesRead === contents.length) throw new Error();
      return credentialKeyFromEnvironment({
        SNMP_CREDENTIAL_KEY: contents.toString("utf8", 0, bytesRead),
      });
    } finally {
      contents.fill(0);
      await file.close();
    }
  } catch {
    throw new CredentialRotationError("invalid_keys");
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      database: { type: "string" },
      "old-key-file": { type: "string" },
      "new-key-file": { type: "string" },
      "dry-run": { type: "boolean" },
      apply: { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.info(usage);
    return;
  }
  const { database, apply, "old-key-file": oldPath, "new-key-file": newPath } = values;
  if (!database || !oldPath || !newPath || (apply && values["dry-run"])) {
    console.error(usage);
    process.exitCode = 1;
    return;
  }

  const mode = apply ? "apply" : "dry-run";
  const oldKey = await readKey(oldPath);
  let newKey: Buffer | undefined;
  try {
    newKey = await readKey(newPath);
    validateRotationKeys(oldKey, newKey);
    const pool = createPgPool("credential-rotation", { max: 1, statement_timeout: 60_000 });
    try {
      const result = await rotateCredentials(pool, { oldKey, newKey, mode, database });
      console.info(JSON.stringify({ event: "credential_rotation_completed", mode, ...result }));
    } finally {
      await pool.end();
    }
  } finally {
    oldKey.fill(0);
    newKey?.fill(0);
  }
}

void main().catch((error: unknown) => {
  const code = error instanceof CredentialRotationError ? error.code : postgresErrorCode(error);
  console.error(JSON.stringify({ event: "credential_rotation_failed", code }));
  process.exitCode = 1;
});
