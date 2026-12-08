import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { type TestContext, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { encryptSecret } from "@syslog/core/credentials";
import { type DevicePollResult, type InterfaceMetric, SnmpPollError } from "@syslog/snmp/client";
import { Pool } from "pg";
import { claimDevices, releasePolls } from "./leases.js";
import { type PollOutcome, savePoll } from "./persistence.js";
import { PollScheduler, type PollSchedulerOptions } from "./scheduler.js";

const databaseUrl = process.env.POLL_TEST_DATABASE_URL;
const integration = { skip: !databaseUrl };
const key = Buffer.alloc(32, 9);
const retry = { baseMs: 30_000, maxMs: 60_000 };
const schedulerOptions: PollSchedulerOptions = {
  batchSize: 3,
  concurrency: 2,
  retry,
  snmp: { pollTimeoutMs: 1_000 },
};
const migrations = new URL("../../../packages/database/drizzle/", import.meta.url);

async function setup(t: TestContext, beforePhase3?: (pool: Pool) => Promise<void>) {
  const schema = `poller_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 3000 });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
  const otherWorker = new Pool({
    connectionString: databaseUrl,
    options: `-c search_path=${schema}`,
  });
  t.after(async () => {
    try {
      await Promise.all([pool.end(), otherWorker.end()]);
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } finally {
      await admin.end();
    }
  });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  for (const file of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
    if (file.startsWith("0004")) await beforePhase3?.(pool);
    const sql = await readFile(new URL(file, migrations), "utf8");
    await pool.query(sql.replaceAll('"public".', `"${schema}".`));
  }
  return { pool, otherWorker };
}

async function addDevices(pool: Pool, count: number) {
  await pool.query(
    `INSERT INTO devices(name, ip_address, snmp_enabled, snmp_version, snmp_username, snmp_security_level,
      snmp_auth_protocol, snmp_auth_secret_encrypted)
    SELECT 'router-' || n, ('192.0.2.' || n)::inet, true, 'v3', 'monitor',
      'authNoPriv', 'sha256', $2 FROM generate_series(1, $1::int) n`,
    [count, encryptSecret("test-auth-secret", key)],
  );
}

function metric(index: number, octets: bigint, inAt: Date, outAt = inAt): InterfaceMetric {
  return {
    index,
    name: `port${index}`,
    description: null,
    adminStatus: 1,
    operStatus: 1,
    lastChangeTicks: 100n,
    inOctets: octets,
    outOctets: octets,
    inObservedAt: inAt,
    outObservedAt: outAt,
    inCounterBits: 64,
    outCounterBits: 64,
    speedBps: 1_000_000_000,
    discontinuityTicks: 0n,
  };
}

function sample(sampledAt: Date, interfaces: InterfaceMetric[] = []): DevicePollResult {
  return {
    sampledAt,
    sysName: "router",
    sysDescr: null,
    uptimeTicks: 6000n,
    hostUptimeTicks: null,
    cpuPercent: 3,
    memory: null,
    disks: [],
    interfaces,
    inventoryIndexes: interfaces.map(({ index }) => index),
    authenticationStatus: "authenticated",
    metricStatus: "partial",
    metricObservedAt: { cpu: sampledAt, system: sampledAt },
    warnings: [],
  };
}

async function due(pool: Pool) {
  await pool.query("UPDATE devices SET next_poll_at=clock_timestamp()");
}

async function saveNext(pool: Pool, outcome: PollOutcome) {
  await due(pool);
  const [device] = await claimDevices(pool, 1, 30_000);
  assert.ok(device);
  assert.equal(await savePoll(pool, device, outcome, retry), true);
  return device;
}

test(
  "migrations preserve legacy SNMPv3 credentials, interfaces, metrics and Syslog",
  integration,
  async (t) => {
    const auth = encryptSecret("legacy-test-auth", key);
    const privacy = encryptSecret("legacy-test-privacy", key);
    const { pool } = await setup(t, async (legacy) => {
      await legacy.query(
        `INSERT INTO devices(name, ip_address, snmp_enabled, last_poll_at, poll_interval_seconds,
          snmp_username, snmp_security_level, snmp_auth_protocol, snmp_privacy_protocol,
          snmp_auth_secret_encrypted, snmp_privacy_secret_encrypted)
        VALUES ('legacy', '192.0.2.1', true, '2026-01-01T00:00:00Z', 30,
          'monitor', 'authPriv', 'sha256', 'aes', $1, $2)`,
        [auth, privacy],
      );
      await legacy.query(`
      INSERT INTO interfaces(device_id, if_index, updated_at)
      SELECT id, 1, '2026-01-01T00:00:00Z' FROM devices;
      INSERT INTO poll_samples(device_id, interface_id, in_octets)
      SELECT device_id, id, 18446744073709551615 FROM interfaces;
      INSERT INTO logs(device_id, source_ip, transport, message, raw_message)
      SELECT id, ip_address, 'udp', 'legacy log', 'fixture' FROM devices;
    `);
    });
    const {
      rows: [record],
    } = await pool.query(`
      SELECT d.next_poll_at, d.snmp_authentication_status, d.snmp_host, d.snmp_port,
      d.snmp_version, d.snmp_community_encrypted, d.snmp_auth_secret_encrypted,
      d.snmp_privacy_secret_encrypted, i.last_seen_at, i.fresh_until,
      s.in_octets, s.in_counter_observed_at, l.message
    FROM devices d JOIN interfaces i ON i.device_id=d.id JOIN poll_samples s ON s.interface_id=i.id
    JOIN logs l ON l.device_id=d.id
  `);
    assert.equal(record.next_poll_at.toISOString(), "2026-01-01T00:00:30.000Z");
    assert.equal(record.snmp_authentication_status, "unknown");
    assert.equal(record.snmp_host, null);
    assert.equal(record.snmp_port, 161);
    assert.equal(record.snmp_version, "v3");
    assert.equal(record.snmp_community_encrypted, null);
    assert.equal(record.snmp_auth_secret_encrypted, auth);
    assert.equal(record.snmp_privacy_secret_encrypted, privacy);
    assert.equal(record.message, "legacy log");
    assert.equal(record.last_seen_at.toISOString(), "2026-01-01T00:00:00.000Z");
    assert.equal(record.fresh_until.toISOString(), "2026-01-01T00:01:00.000Z");
    assert.equal(record.in_octets, "18446744073709551615");
    assert.equal(record.in_counter_observed_at, null);
  },
);

test(
  "uses the v2c default and decrypts only the selected protocol without fallback",
  integration,
  async (t) => {
    const { pool } = await setup(t);
    await addDevices(pool, 1);
    const community = " test-community ";
    const ciphertext = encryptSecret(community, key);
    await assert.rejects(
      pool.query(
        `INSERT INTO devices(name, ip_address, snmp_enabled) VALUES ('missing', '192.0.2.3', true)`,
      ),
      { code: "23514" },
    );
    await assert.rejects(
      pool.query(
        `INSERT INTO devices(name, ip_address, snmp_version) VALUES ('v1', '192.0.2.3', 'v1')`,
      ),
      { code: "23514" },
    );
    await pool.query(
      `INSERT INTO devices(name, ip_address, snmp_enabled, snmp_community_encrypted)
    VALUES ('community-router', '192.0.2.2', true, $1)`,
      [ciphertext],
    );
    const versions: string[] = [];
    const scheduler = new PollScheduler(pool, key, schedulerOptions, async (config) => {
      versions.push(config.version ?? "missing");
      if (config.host === "192.0.2.1") {
        assert.equal(config.version, "v3");
        assert.equal(config.authKey, "test-auth-secret");
        throw new SnmpPollError("authentication", "reachable", "failed");
      }
      assert.equal(config.version, "v2c");
      assert.equal(config.community, community);
      return { ...sample(new Date()), authenticationStatus: "not_applicable" };
    });
    assert.equal(await scheduler.runCycle(new AbortController().signal), 2);
    assert.deepEqual(versions.sort(), ["v2c", "v3"]);
    const { rows } = await pool.query(`
    SELECT snmp_version, snmp_authentication_status, snmp_auth_secret_encrypted IS NULL AS no_auth_secret,
      snmp_community_encrypted FROM devices ORDER BY ip_address
  `);
    assert.deepEqual(rows, [
      {
        snmp_version: "v3",
        snmp_authentication_status: "failed",
        no_auth_secret: false,
        snmp_community_encrypted: null,
      },
      {
        snmp_version: "v2c",
        snmp_authentication_status: "not_applicable",
        no_auth_secret: true,
        snmp_community_encrypted: ciphertext,
      },
    ]);
  },
);

test(
  "concurrent workers honor batch and concurrency limits without polling a device twice",
  integration,
  async (t) => {
    const { pool, otherWorker } = await setup(t);
    await addDevices(pool, 10);
    await pool.query("INSERT INTO devices(name, ip_address) VALUES ('disabled', '192.0.2.11')");
    const seen = new Map<string, number>();
    const firstWave = Promise.withResolvers<void>();
    const guard = setTimeout(() => firstWave.resolve(), 2_000);
    t.after(() => clearTimeout(guard));
    let active = 0;
    let maxActive = 0;
    const makeScheduler = (db: Pool) =>
      new PollScheduler(db, key, schedulerOptions, async ({ host }) => {
        active++;
        maxActive = Math.max(maxActive, active);
        seen.set(host, (seen.get(host) ?? 0) + 1);
        if (active === 4) firstWave.resolve();
        await firstWave.promise;
        active--;
        return sample(new Date());
      });
    const { signal } = new AbortController();
    assert.deepEqual(
      await Promise.all([
        makeScheduler(pool).runCycle(signal),
        makeScheduler(otherWorker).runCycle(signal),
      ]),
      [3, 3],
    );
    assert.equal(maxActive, 4);
    assert.equal(seen.size, 6);
    assert.ok([...seen.values()].every((count) => count === 1));
    const {
      rows: [counts],
    } = await pool.query(`
    SELECT count(*) FILTER (WHERE last_poll_at IS NOT NULL)::int AS polled,
      count(*) FILTER (WHERE poll_lease_token IS NOT NULL)::int AS leased FROM devices
  `);
    assert.deepEqual(counts, { polled: 6, leased: 0 });
  },
);

test(
  "expired leases can be reclaimed and old owners cannot write or release them",
  integration,
  async (t) => {
    const { pool, otherWorker } = await setup(t);
    await addDevices(pool, 1);
    const [old] = await claimDevices(pool, 1, 30000);
    assert.ok(old);
    assert.deepEqual(await claimDevices(otherWorker, 1, 30000), []);
    await pool.query(
      "UPDATE devices SET poll_lease_expires_at=clock_timestamp() - interval '1 second'",
    );
    const [current] = await claimDevices(otherWorker, 1, 30000);
    assert.ok(current);
    assert.notEqual(current.poll_lease_token, old.poll_lease_token);
    assert.equal(await savePoll(pool, old, { data: sample(new Date()) }, retry), false);
    await releasePolls(pool, [old]);
    assert.equal(await savePoll(otherWorker, current, { data: sample(new Date()) }, retry), true);
    const { rows } = await pool.query("SELECT count(*)::int AS samples FROM poll_samples");
    assert.equal(rows[0].samples, 1);
  },
);

test(
  "device edits fence in-flight results while the active lease prevents overlap",
  integration,
  async (t) => {
    const { pool, otherWorker } = await setup(t);
    await addDevices(pool, 1);
    const [previous] = await claimDevices(pool, 1, 30_000);
    assert.ok(previous);
    await pool.query(
      "UPDATE devices SET snmp_port=1161, updated_at=updated_at + interval '1 second'",
    );
    assert.deepEqual(await claimDevices(otherWorker, 1, 30_000), []);
    assert.equal(await savePoll(pool, previous, { data: sample(new Date()) }, retry), false);
    await releasePolls(pool, [previous]);
    const [updated] = await claimDevices(otherWorker, 1, 30_000);
    assert.ok(updated);
    assert.equal(updated.snmp_port, 1161);
    assert.equal(await savePoll(otherWorker, updated, { data: sample(new Date()) }, retry), true);
    const { rows } = await pool.query("SELECT count(*)::int AS samples FROM poll_samples");
    assert.deepEqual(rows, [{ samples: 1 }]);
  },
);

test(
  "records auth and transport outcomes separately and resets exponential retry on success",
  integration,
  async (t) => {
    const { pool } = await setup(t);
    await addDevices(pool, 1);
    async function state() {
      const {
        rows: [row],
      } = await pool.query(`
      SELECT status, snmp_transport_status, snmp_authentication_status, snmp_metric_status,
        poll_failure_count, poll_failure_code, snmp_metric_fresh_until,
        extract(epoch FROM (next_poll_at - clock_timestamp()))::float AS retry_seconds
      FROM devices
    `);
      return row;
    }
    await saveNext(pool, { error: new SnmpPollError("authentication", "reachable", "failed") });
    const rejected = await state();
    assert.equal(rejected.status, "down");
    assert.equal(rejected.snmp_transport_status, "reachable");
    assert.equal(rejected.snmp_authentication_status, "failed");
    assert.equal(rejected.snmp_metric_status, "unavailable");
    assert.equal(rejected.poll_failure_count, 1);
    assert.ok(rejected.retry_seconds > 25 && rejected.retry_seconds <= 30);
    await saveNext(pool, { error: new SnmpPollError("poll_timeout", "unreachable") });
    const timeout = await state();
    assert.equal(timeout.status, "down");
    assert.equal(timeout.snmp_transport_status, "unreachable");
    assert.equal(timeout.snmp_authentication_status, "unknown");
    assert.equal(timeout.poll_failure_count, 2);
    assert.ok(timeout.retry_seconds > 55 && timeout.retry_seconds <= 60);
    const observed = new Date();
    await saveNext(pool, { data: sample(observed) });
    const success = await state();
    assert.equal(success.snmp_authentication_status, "authenticated");
    assert.equal(success.snmp_metric_status, "partial");
    assert.equal(success.poll_failure_count, 0);
    assert.equal(success.poll_failure_code, null);
    assert.equal(Date.parse(success.snmp_metric_fresh_until.cpu), observed.getTime() + 120_000);
  },
);

test(
  "reconciles only complete inventory and uses directional timestamps with exact counters",
  integration,
  async (t) => {
    const { pool } = await setup(t);
    await addDevices(pool, 1);
    const start = Date.now() - 300_000;
    const at = (seconds: number) => new Date(start + seconds * 1000);
    const octets = 9_007_199_254_740_993n;
    await saveNext(pool, {
      data: sample(at(0), [metric(1, octets, at(1), at(2)), metric(2, octets, at(1))]),
    });
    await saveNext(pool, {
      data: {
        ...sample(at(10), [
          { ...metric(1, octets + 280n, at(15), at(22)), outOctets: octets + 400n },
        ]),
        inventoryIndexes: null,
        warnings: [{ code: "request_timeout" }],
      },
    });
    const {
      rows: [rates],
    } = await pool.query(`
    SELECT in_octets, in_bytes_per_second, out_bytes_per_second, in_counter_observed_at, out_counter_observed_at
    FROM poll_samples WHERE interface_id IS NOT NULL ORDER BY sampled_at DESC LIMIT 1
  `);
    assert.equal(rates.in_octets, (octets + 280n).toString());
    assert.equal(rates.in_bytes_per_second, 20);
    assert.equal(rates.out_bytes_per_second, 20);
    assert.deepEqual(rates.in_counter_observed_at, at(15));
    assert.deepEqual(rates.out_counter_observed_at, at(22));
    const {
      rows: [missed],
    } = await pool.query(`
    SELECT stale_at, fresh_until < now() AS inventory_expired, in_counter_fresh_until < now() AS counter_expired
    FROM interfaces WHERE if_index=2
  `);
    assert.deepEqual(missed, { stale_at: null, inventory_expired: true, counter_expired: true });
    await saveNext(pool, {
      data: sample(at(30), [{ ...metric(1, 50n, at(31)), discontinuityTicks: 6020n }]),
    });
    const {
      rows: [reset],
    } = await pool.query(`
    SELECT s.in_bytes_per_second, s.out_bytes_per_second, i.stale_at AS removed_at
    FROM poll_samples s CROSS JOIN interfaces i WHERE s.interface_id IS NOT NULL AND i.if_index=2
    ORDER BY s.sampled_at DESC LIMIT 1
  `);
    assert.deepEqual(reset, {
      in_bytes_per_second: null,
      out_bytes_per_second: null,
      removed_at: at(30),
    });
    await saveNext(pool, { data: sample(at(40)) });
    const {
      rows: [empty],
    } = await pool.query("SELECT count(*)::int AS active FROM interfaces WHERE stale_at IS NULL");
    assert.equal(empty.active, 0);
  },
);

test(
  "shutdown cancels and releases work before another worker can take over",
  integration,
  async (t) => {
    const { pool, otherWorker } = await setup(t);
    await addDevices(pool, 1);
    const started = Promise.withResolvers<void>();
    const scheduler = new PollScheduler(pool, key, schedulerOptions, async (_device, options) => {
      started.resolve();
      const signal = typeof options === "number" ? undefined : options?.signal;
      await delay(5000, undefined, signal ? { signal } : undefined);
      throw new Error("poll did not cancel");
    });
    const shutdown = new AbortController();
    const active = scheduler.runCycle(shutdown.signal);
    await started.promise;
    assert.deepEqual(await claimDevices(otherWorker, 1, 30000), []);
    shutdown.abort();
    assert.equal(await active, 1);
    assert.equal((await claimDevices(otherWorker, 1, 30000)).length, 1);
    const {
      rows: [row],
    } = await pool.query("SELECT last_poll_at, poll_failure_count FROM devices");
    assert.deepEqual(row, { last_poll_at: null, poll_failure_count: 0 });
  },
);
