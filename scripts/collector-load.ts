import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createSocket } from "node:dgram";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { createPgPool } from "@syslog/database/pool";
import { startCollector } from "../apps/collector/src/collector.js";
import { collectorConfig } from "../apps/collector/src/config.js";
import { prepareBatch, storeBatch } from "../apps/collector/src/syslog/ingest.js";

const testDatabaseUrl = process.env.COLLECTOR_TEST_DATABASE_URL;
if (!testDatabaseUrl)
  throw new Error("Set COLLECTOR_TEST_DATABASE_URL to a disposable PostgreSQL database");
const url = new URL(testDatabaseUrl);
if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
  throw new Error("The collector load test requires a local PostgreSQL database");

const previousUrl = process.env.DATABASE_URL;
const schema = `collector_load_${randomUUID().replaceAll("-", "")}`;
process.env.DATABASE_URL = url.toString();
const admin = createPgPool("collector-load");
url.searchParams.set("options", `-c search_path=${schema}`);
process.env.DATABASE_URL = url.toString();
const pool = createPgPool("collector-load-check");
const host = "127.0.0.1";

async function exercise(
  name: string,
  count: number,
  batchSize: number,
  packetsPerTick: number,
  pressure = false,
) {
  const defaults = collectorConfig({});
  const udp = createSocket("udp4");
  let receiveBufferBytes: unknown;
  const collector = await startCollector(
    {
      ...defaults,
      host,
      port: 0,
      queue: { ...defaults.queue, batchSize, ...(pressure ? { maxMessages: 128 } : {}) },
    },
    (_level, event, fields) => {
      if (event === "udp_listening") receiveBufferBytes = fields?.receiveBufferBytes;
    },
  );
  const lock = pressure ? await pool.connect() : null;
  let sendMs = 0;
  let completeMs = 0;
  try {
    if (lock) {
      await lock.query("BEGIN");
      await lock.query("SELECT id FROM devices WHERE ip_address='127.0.0.1' FOR NO KEY UPDATE");
    }
    const started = performance.now();
    for (let n = 0; n < count; n += packetsPerTick) {
      await Promise.all(
        Array.from(
          { length: Math.min(packetsPerTick, count - n) },
          (_, i) =>
            new Promise<void>((resolve, reject) => {
              const packet = `<165>1 2026-12-01T00:00:00+07:00 benchmark app 42 ${name} [obs@32473 id="${n + i}"] payload`;
              udp.send(packet, collector.address.port, host, (error) =>
                error ? reject(error) : resolve(),
              );
            }),
        ),
      );
      if (n + packetsPerTick < count) await delay(5);
    }
    sendMs = performance.now() - started;
    const settled = performance.now() + 150;
    while (collector.snapshot().received < count && performance.now() < settled) await delay(5);
    if (lock) await lock.query("ROLLBACK");
    await collector.close();
    completeMs = performance.now() - started;
  } finally {
    lock?.release(true);
    udp.close();
    await collector.close();
  }

  const stats = collector.snapshot();
  const {
    rows: [persisted],
  } = await pool.query<{ count: number; distinct: number; valid: boolean; recent: Date }>(
    `SELECT count(*)::int, count(DISTINCT (structured_data->0->'params'->0->>'value'))::int AS distinct,
      bool_and(device_id IS NOT NULL AND source_ip='127.0.0.1'::inet AND source_port > 0
        AND hostname='benchmark' AND application='app' AND process_id='42'
        AND event_timestamp='2026-11-30T17:00:00Z'::timestamptz AND facility=20 AND severity=5
        AND raw_message LIKE '<165>1 %'
        AND structured_data @> '[{"id":"obs@32473"}]') AS valid,
      max(received_at) AS recent
    FROM logs WHERE message_id=$1`,
    [name],
  );
  assert.ok(persisted?.valid);
  assert.equal(stats.persisted, persisted.count);
  assert.equal(persisted.distinct, persisted.count);
  assert.equal(stats.pendingMessages + stats.inFlightMessages + stats.bufferedBytes, 0);
  assert.equal(
    stats.persisted + stats.droppedQueueFull + stats.droppedShutdown + stats.droppedDatabase,
    stats.received,
  );
  assert.equal(stats.droppedDatabase + stats.droppedShutdown, 0);
  if (pressure) assert.ok(stats.droppedQueueFull > 0 && stats.highWaterMessages === 128);
  const {
    rows: [device],
  } = await pool.query<{ last_log_at: Date }>(
    "SELECT last_log_at FROM devices WHERE ip_address='127.0.0.1'",
  );
  assert.deepEqual(device?.last_log_at, persisted.recent);
  console.log(
    JSON.stringify({
      scenario: name,
      sent: count,
      beforeCollector: count - stats.received,
      batchSize,
      receiveBufferBytes,
      sendMs: Math.round(sendMs),
      elapsedMs: Math.round(completeMs),
      persistedPerSecond: Math.round((stats.persisted * 1000) / completeMs),
      ...stats,
    }),
  );
}

try {
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const migration = await readFile(
    new URL("../packages/database/drizzle/0000_minor_gressill.sql", import.meta.url),
    "utf8",
  );
  await pool.query(migration.replaceAll('"public".', `"${schema}".`));
  await pool.query("INSERT INTO devices(name,ip_address) VALUES ('load fixture','127.0.0.1')");
  await exercise("batch-one", 12_000, 1, 80);
  await exercise("batch-256", 12_000, 256, 80);
  await exercise("overload", 4000, 64, 200, true);

  const [replayed] = prepareBatch(
    [
      {
        payload: Buffer.from("<13>1 invalid router app 42 replay - test"),
        receivedAt: new Date(0),
        sourceIp: "127.0.0.1",
        sourcePort: 1000,
      },
    ],
    0,
  );
  await storeBatch(pool, [replayed]);
  await storeBatch(pool, [replayed]);
  const {
    rows: [row],
  } = await pool.query<{ copies: number; valid: boolean }>(
    `SELECT count(*)::int AS copies, bool_and(event_timestamp IS NULL AND d.last_log_at > received_at) AS valid
    FROM logs l JOIN devices d ON l.device_id=d.id WHERE l.id=$1`,
    [replayed.id],
  );
  assert.deepEqual(row, { copies: 1, valid: true });
  console.log(
    "PASS PostgreSQL retry idempotence, invalid time handling and monotonic device last_log_at",
  );
} finally {
  if (previousUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = previousUrl;
  await pool.end();
  try {
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  } finally {
    await admin.end();
  }
}
