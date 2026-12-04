import assert from "node:assert/strict";
import { test } from "node:test";
import { collectorConfig } from "./config.js";

test("collector applies environment overrides and preserves independent count/byte bounds", () => {
  const config = collectorConfig({
    SYSLOG_QUEUE_MAX_MESSAGES: "7",
    SYSLOG_QUEUE_MAX_BYTES: "100",
    SYSLOG_BATCH_SIZE: "30",
    SYSLOG_UDP_PORT: "5516",
    SYSLOG_DB_RETRIES: "0",
    SYSLOG_RFC3164_OFFSET_MINUTES: "-480",
  });
  assert.equal(config.port, 5516);
  assert.equal(config.queue.maxBytes, 100);
  assert.equal(config.queue.batchSize, 7);
  assert.equal(config.queue.retries, 0);
  assert.equal(config.legacyOffsetMinutes, -480);
});

test("collector rejects incomplete or out-of-range integer settings", () => {
  for (const value of ["5514udp", "65536", "0", "1.5", "1e3"])
    assert.throws(() => collectorConfig({ SYSLOG_UDP_PORT: value }), /SYSLOG_UDP_PORT/);
});
