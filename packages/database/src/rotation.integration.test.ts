import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { decryptSecret, encryptSecret } from "@syslog/core/credentials";
import { Pool } from "pg";

const fixtureUrl = process.env.ROTATION_TEST_DATABASE_URL;

test("rotation CLI verifies and atomically re-encrypts v2c and v3, preserving disabled rows and nulls", {
  skip: !fixtureUrl,
}, async (t) => {
  const target = new URL(fixtureUrl ?? "");
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(target.hostname));
  assert.match(target.pathname, /^\/rotation_test(?:_[a-z0-9]+)?$/);
  const database = target.pathname.slice(1);
  const pool = new Pool({ connectionString: fixtureUrl });
  t.after(() => pool.end());
  assert.equal(
    (await pool.query("SELECT count(*)::int AS count FROM public.devices")).rows[0].count,
    0,
  );

  const directory = await mkdtemp(join(tmpdir(), "syslog-rotation-"));
  const oldPath = join(directory, "old.key");
  const newPath = join(directory, "new.key");
  const invalidPath = join(directory, "invalid.key");
  t.after(async () => {
    await Promise.allSettled([oldPath, newPath, invalidPath].map((path) => unlink(path)));
    await rmdir(directory);
  });
  const oldKey = randomBytes(32);
  const newKey = randomBytes(32);
  await writeFile(oldPath, `${oldKey.toString("base64")}\r\n`, { mode: 0o600 });
  await writeFile(newPath, newKey.toString("base64url"), { mode: 0o600 });
  await writeFile(invalidPath, "invalid-format", { mode: 0o600 });
  const secrets = Array.from({ length: 4 }, () => randomBytes(20).toString("hex"));
  const [community, authentication, privacy, disabled] = secrets.map((secret) =>
    encryptSecret(secret, oldKey),
  );
  await pool.query(
    `INSERT INTO public.devices
    (id,name,ip_address,snmp_enabled,snmp_version,snmp_community_encrypted,snmp_auth_secret_encrypted,snmp_privacy_secret_encrypted)
    VALUES ('00000000-0000-0000-0000-000000000001','v2c','192.0.2.1',true,'v2c',$1,null,null),
           ('00000000-0000-0000-0000-000000000002','v3','192.0.2.2',true,'v3',null,$2,$3),
           ('00000000-0000-0000-0000-000000000003','disabled','192.0.2.3',false,'v2c',$4,null,null),
           ('00000000-0000-0000-0000-000000000004','empty','192.0.2.4',false,'v3',null,null,null)`,
    [community, authentication, privacy, disabled],
  );

  async function rows() {
    return (
      await pool.query(`SELECT id, snmp_enabled, snmp_version, snmp_community_encrypted AS community,
      snmp_auth_secret_encrypted AS auth, snmp_privacy_secret_encrypted AS privacy FROM public.devices ORDER BY id`)
    ).rows;
  }

  function run({ from = oldPath, to = newPath, name = database, apply = false } = {}) {
    const { stdout, stderr, status } = spawnSync(
      process.execPath,
      [
        "--no-env-file",
        "run",
        "db:rotate-snmp-credentials",
        "--database",
        name,
        "--old-key-file",
        from,
        "--new-key-file",
        to,
        ...(apply ? ["--apply"] : []),
      ],
      {
        cwd: fileURLToPath(new URL("../../..", import.meta.url)),
        env: { ...process.env, DATABASE_URL: fixtureUrl },
        encoding: "utf8",
      },
    );
    assert.ok(
      ![oldKey.toString("base64"), newKey.toString("base64url"), ...secrets].some((value) =>
        (stdout + stderr).includes(value),
      ),
      "rotation output exposed key or plaintext",
    );
    const events = (stdout + stderr).split(/\r?\n/).filter((line) => line.startsWith("{"));
    assert.equal(events.length, 1, "expected a single sanitized rotation result");
    return { status, event: JSON.parse(events[0] ?? "null") };
  }

  const original = await rows();
  const dry = run();
  assert.deepEqual(dry, {
    status: 0,
    event: { event: "credential_rotation_completed", mode: "dry-run", devices: 3, credentials: 4 },
  });
  assert.deepEqual(await rows(), original);
  for (const [options, code] of [
    [{ from: invalidPath }, "invalid_keys"],
    [{ to: oldPath }, "invalid_keys"],
    [{ from: newPath, to: oldPath }, "old_key_check_failed"],
    [{ name: "different_database" }, "database_mismatch"],
  ] as const) {
    assert.deepEqual(run({ ...options, apply: true }), {
      status: 1,
      event: { event: "credential_rotation_failed", code },
    });
    assert.deepEqual(await rows(), original);
  }

  await pool.query(`CREATE FUNCTION public.fixture_reject_rotation() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF OLD.snmp_version='v3' THEN RAISE EXCEPTION 'fixture rejected the second write'; END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER fixture_reject_rotation BEFORE UPDATE ON public.devices
      FOR EACH ROW EXECUTE FUNCTION public.fixture_reject_rotation()`);
  assert.deepEqual(run({ apply: true }), {
    status: 1,
    event: { event: "credential_rotation_failed", code: "P0001" },
  });
  assert.deepEqual(await rows(), original);
  await pool.query(
    "DROP TRIGGER fixture_reject_rotation ON public.devices; DROP FUNCTION public.fixture_reject_rotation()",
  );

  assert.deepEqual(run({ apply: true }), {
    status: 0,
    event: { event: "credential_rotation_completed", mode: "apply", devices: 3, credentials: 4 },
  });
  const rotated = await rows();
  for (const [i, row] of rotated.entries()) {
    assert.equal(row.snmp_enabled, original[i].snmp_enabled);
    assert.equal(row.snmp_version, original[i].snmp_version);
    for (const column of ["community", "auth", "privacy"]) {
      const before = original[i][column];
      const after = row[column];
      if (before === null) assert.equal(after, null);
      else {
        assert.ok(
          before !== after && decryptSecret(before, oldKey) === decryptSecret(after, newKey),
        );
        assert.throws(() => decryptSecret(after, oldKey));
      }
    }
  }
  assert.equal(run({ from: newPath, to: oldPath }).status, 0);
  assert.equal(run({ from: newPath, to: oldPath, apply: true }).status, 0);
  const reverted = await rows();
  assert.ok(reverted[0].community && decryptSecret(reverted[0].community, oldKey) === secrets[0]);
  assert.ok(reverted[1].auth && decryptSecret(reverted[1].auth, oldKey) === secrets[1]);
  assert.ok(reverted[1].privacy && decryptSecret(reverted[1].privacy, oldKey) === secrets[2]);
  assert.ok(reverted[2].community && decryptSecret(reverted[2].community, oldKey) === secrets[3]);
});
