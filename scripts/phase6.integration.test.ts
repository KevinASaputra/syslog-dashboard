import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Pool } from "pg";
import { prepareBatch, storeBatch } from "../apps/collector/src/syslog/ingest.js";
import { claimDevices } from "../apps/poller/src/leases.js";
import { savePoll } from "../apps/poller/src/persistence.js";
import { type LogRow, logPage, logPageQuery } from "../apps/web/src/features/logs/pagination.js";
import { retentionConfig, runRetention } from "../packages/database/src/retention.js";

const testUrl = process.env.PHASE6_TEST_DATABASE_URL;

test("Phase 6 preserves cursor ordering, limits maintenance, and permits only scoped runtime operations", {
  skip: !testUrl,
}, async (t) => {
  const url = new URL(testUrl ?? "");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  assert.match(url.pathname, /^\/phase6_test(?:_[a-z0-9]+)?$/);
  const admin = new Pool({ connectionString: url.toString() });
  const as = (role: string) =>
    new Pool({ connectionString: url.toString(), options: `-c role=${role}` });
  const web = as("syslog_web");
  const collector = as("syslog_collector");
  const poller = as("syslog_poller");
  const maintenance = as("syslog_maintenance");
  t.after(() =>
    Promise.all([admin, web, collector, poller, maintenance].map((pool) => pool.end())),
  );
  const {
    rows: [initial],
  } = await admin.query(
    "SELECT (SELECT count(*) FROM logs)::int AS logs, (SELECT count(*) FROM devices)::int AS devices",
  );
  assert.deepEqual(initial, { logs: 0, devices: 0 });
  const grants = await readFile(
    new URL("../packages/database/operations/runtime-grants.sql", import.meta.url),
    "utf8",
  );
  await admin.query(grants.replace(/^\\set.*$/m, ""));
  const {
    rows: [schemaAccess],
  } = await web.query("SELECT has_schema_privilege(current_user, 'public', 'CREATE') AS allowed");
  assert.equal(schemaAccess.allowed, false);

  await web.query(
    "INSERT INTO users(username,password_hash,role) VALUES('phase6-fixture','test-only','viewer')",
  );
  await web.query(`INSERT INTO sessions (token_hash,user_id,expires_at)
    SELECT 'live-session', id, now()+interval '1 day' FROM users WHERE username='phase6-fixture'`);
  await admin.query(`INSERT INTO sessions(token_hash,user_id,expires_at)
    SELECT 'expired-' || n,id,now()-interval '5 days' FROM users,generate_series(1,3) n`);
  await web.query(`INSERT INTO devices(name,ip_address,snmp_enabled,snmp_version,snmp_auth_secret_encrypted)
    VALUES ('phase6-fixture','192.0.2.45',true,'v3','test-only')`);
  await admin.query(`INSERT INTO logs(id,received_at,source_ip,transport,hostname,severity,message,raw_message)
    SELECT ('00000000-0000-0000-0000-00000000000' || n)::uuid,
      timestamptz '2026-01-01 UTC' + ((n+1)/2) * interval '1 microsecond',
      '192.0.2.45', 'udp', 'group_%', 4, 'log-' || n, 'raw' FROM generate_series(1,5) n`);
  async function page(filters: Record<string, string>) {
    const query = logPageQuery(
      new URLSearchParams({ source: "group_%", severity: "4", pageSize: "2", ...filters }),
    );
    const { rows } = await web.query<LogRow>(query.text, query.values);
    return logPage(rows, query);
  }
  const top = await page({});
  assert.deepEqual(
    top.items.map(({ message }) => message),
    ["log-5", "log-4"],
  );
  assert.ok(top.older);
  await admin.query(`INSERT INTO logs (source_ip,transport,hostname,severity,message,raw_message)
    VALUES('192.0.2.45','udp','group_%',4,'new-arrival','raw')`);
  const middle = await page({ older: top.older });
  assert.deepEqual(
    middle.items.map(({ message }) => message),
    ["log-3", "log-2"],
  );
  assert.ok(middle.newer && middle.older);
  assert.deepEqual(
    (await page({ older: middle.older })).items.map(({ message }) => message),
    ["log-1"],
  );
  assert.deepEqual(
    (await page({ newer: middle.newer })).items.map(({ message }) => message),
    ["log-5", "log-4"],
  );

  await assert.rejects(web.query("SELECT snmp_auth_secret_encrypted FROM devices"), {
    code: "42501",
  });
  await assert.rejects(web.query("SELECT snmp_community_encrypted FROM devices"), {
    code: "42501",
  });
  const { rows: protocols } = await web.query("SELECT snmp_version FROM devices");
  assert.deepEqual(protocols, [{ snmp_version: "v3" }]);
  const { rows: credentialPresence } = await web.query(
    "SELECT has_community, has_auth_secret, has_privacy_secret FROM device_credential_presence",
  );
  assert.deepEqual(credentialPresence, [
    { has_community: false, has_auth_secret: true, has_privacy_secret: false },
  ]);
  assert.equal(
    (await web.query("UPDATE devices SET snmp_port=1161 WHERE name='phase6-fixture'")).rowCount,
    1,
  );
  await assert.rejects(poller.query("SELECT * FROM device_credential_presence"), { code: "42501" });
  await assert.rejects(web.query("DELETE FROM logs WHERE false"), { code: "42501" });
  await assert.rejects(collector.query("SELECT password_hash FROM users"), { code: "42501" });
  await assert.rejects(poller.query("SELECT token_hash FROM sessions"), { code: "42501" });
  await assert.rejects(maintenance.query("SELECT raw_message FROM logs"), { code: "42501" });

  const rows = prepareBatch(
    [
      {
        payload: Buffer.from("<13>1 - phase6 collector - ID - fixture"),
        sourceIp: "192.0.2.45",
        sourcePort: 5514,
        receivedAt: new Date(),
      },
    ],
    0,
  );
  await storeBatch(collector, rows);
  const [device] = await claimDevices(poller, 1, 30_000);
  assert.ok(device);
  const sampledAt = new Date();
  assert.equal(
    await savePoll(
      poller,
      device,
      {
        data: {
          sampledAt,
          sysName: null,
          sysDescr: null,
          uptimeTicks: 500n,
          hostUptimeTicks: null,
          cpuPercent: null,
          memory: null,
          disks: [],
          inventoryIndexes: [1],
          authenticationStatus: "authenticated",
          metricStatus: "partial",
          metricObservedAt: {},
          warnings: [],
          interfaces: [
            {
              index: 1,
              name: "port",
              description: null,
              adminStatus: 1,
              operStatus: 1,
              lastChangeTicks: null,
              speedBps: 1_000_000_000,
              discontinuityTicks: null,
              inOctets: 100n,
              outOctets: 200n,
              inObservedAt: sampledAt,
              outObservedAt: sampledAt,
              inCounterBits: 64,
              outCounterBits: 64,
            },
          ],
        },
      },
      { baseMs: 1000, maxMs: 2000 },
    ),
    true,
  );

  await admin.query(`INSERT INTO poll_samples(device_id,sampled_at)
    SELECT id,now()-interval '5 days' FROM devices`);
  const preview: { eligible?: string }[] = [];
  const applied: { deleted?: number }[] = [];
  const settings = {
    DB_RETENTION_SYSLOG_DAYS: "1",
    DB_RETENTION_SNMP_DAYS: "1",
    DB_RETENTION_SESSION_DAYS: "1",
    DB_RETENTION_BATCH_SIZE: "1",
    DB_RETENTION_MAX_BATCHES: "1",
  };
  assert.equal(
    await runRetention(maintenance, retentionConfig([], settings), (report) =>
      preview.push(report),
    ),
    "completed",
  );
  assert.deepEqual(
    preview.map(({ eligible }) => eligible),
    ["5", "1", "3"],
  );
  const {
    rows: [sessionCounts],
  } = await admin.query("SELECT count(*)::int AS sessions FROM sessions");
  assert.equal(sessionCounts.sessions, 4);
  assert.equal(
    await runRetention(maintenance, retentionConfig(["--apply"], settings), (report) =>
      applied.push(report),
    ),
    "completed",
  );
  assert.deepEqual(
    applied.map(({ deleted }) => deleted),
    [1, 1, 1],
  );
  const {
    rows: [after],
  } = await admin.query(`SELECT
    (SELECT count(*) FROM logs WHERE message IN ('new-arrival','fixture'))::int AS fresh_logs,
    (SELECT count(*) FROM sessions WHERE token_hash='live-session')::int AS live_sessions,
    (SELECT count(*) FROM poll_samples WHERE sampled_at >= now()-interval '1 day')::int AS recent_samples`);
  assert.deepEqual(after, { fresh_logs: 2, live_sessions: 1, recent_samples: 2 });
});
