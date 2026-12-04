import assert from "node:assert/strict";
import { test } from "node:test";
import { retentionConfig, runRetention } from "./retention.js";

test("retention never connects without an explicitly configured policy", async () => {
  for (const args of [[], ["--dry-run"], ["--apply"]]) {
    const config = retentionConfig(args, {});
    assert.equal(
      await runRetention({ connect: () => assert.fail("database connection") }, config, () =>
        assert.fail("unexpected report"),
      ),
      "disabled",
    );
  }
});

test("retention defaults to dry-run and validates flags and bounded batches", () => {
  const config = retentionConfig([], {
    DB_RETENTION_SESSION_DAYS: "7",
    DB_RETENTION_BATCH_SIZE: "25",
  });
  assert.equal(config.mode, "dry-run");
  assert.equal(config.jobs.length, 1);
  assert.equal(config.jobs[0]?.table, "sessions");
  assert.equal(retentionConfig([], { DB_RETENTION_SESSION_DAYS: "0" }).jobs[0]?.days, 0);
  assert.equal(config.batchSize, 25);
  assert.throws(() => retentionConfig(["--apply", "--dry-run"], {}), /Usage/);
  assert.throws(() => retentionConfig([], { DB_RETENTION_SYSLOG_DAYS: "0" }), /SYSLOG/);
  assert.throws(
    () => retentionConfig(["--apply"], { DB_RETENTION_BATCH_SIZE: "100000" }),
    /BATCH_SIZE/,
  );
});
