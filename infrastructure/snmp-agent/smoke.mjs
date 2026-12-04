import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { credentialKeyFromEnvironment, decryptSecret } from "@syslog/core/credentials";
import { createPgPool } from "@syslog/database/pool";
import { hashPassword, verifyPassword } from "./apps/web/src/lib/auth/password";

const baseUrl = "http://127.0.0.1:3000";
const [phase] = process.argv.slice(2);
const {
  SNMP_LAB_ADMIN_USERNAME: admin,
  SNMP_LAB_ADMIN_PASSWORD: adminPassword,
  SNMP_LAB_USERNAME: securityName,
  SNMP_LAB_AUTH_PASSPHRASE: auth,
  SNMP_LAB_PRIV_PASSPHRASE: priv,
} = process.env;
assert.equal(
  process.env.POSTGRES_DB,
  "phase4lab",
  "Smoke tests require the dedicated lab database.",
);
assert.ok(admin && adminPassword && securityName && auth && priv, "Missing lab environment.");

const pool = createPgPool("snmp-lab", { max: 1 });
const key = credentialKeyFromEnvironment();
const good = { name: "SNMP Lab Agent", ipAddress: "192.0.2.161", authSecret: auth };
const bad = {
  name: "SNMP Lab Invalid Credentials",
  ipAddress: "192.0.2.162",
  authSecret: `invalid-${auth}`,
};
let cookie;

function decodeAttribute(value = "") {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt);/gi, (_, part) => {
    if (part.startsWith("#x")) return String.fromCodePoint(Number.parseInt(part.slice(2), 16));
    if (part.startsWith("#")) return String.fromCodePoint(Number(part.slice(1)));
    return { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">" }[part];
  });
}

async function getPage(path) {
  const headers = cookie ? { cookie } : undefined;
  const response = await fetch(baseUrl + path, {
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(60_000),
  });
  assert.equal(response.status, 200, `GET ${path}`);
  return response.text();
}

async function submit(path, selection, values) {
  const page = await getPage(path);
  const form = [...page.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)].find((entry) =>
    entry[1].includes(`name="${selection}"`),
  );
  assert.ok(form, `Form field ${selection} missing on ${path}`);
  const body = new FormData();
  for (const match of form[1].matchAll(/<input\b[^>]*>/g)) {
    const attrs = Object.fromEntries(
      [...match[0].matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [
        name,
        decodeAttribute(value),
      ]),
    );
    if (attrs.type === "hidden" && attrs.name) body.append(attrs.name, attrs.value ?? "");
  }
  assert.ok(
    [...body.keys()].some((name) => name.startsWith("$ACTION_")),
    "Server Action form has no action metadata",
  );
  for (const [name, value] of Object.entries(values)) body.set(name, value);
  return fetch(baseUrl + path, {
    method: "POST",
    headers: { origin: baseUrl, ...(cookie ? { cookie } : {}) },
    redirect: "manual",
    body,
    signal: AbortSignal.timeout(60_000),
  });
}

async function logIn() {
  const existing = (
    await pool.query(
      "SELECT password_hash FROM users WHERE username=$1 AND role='admin' AND active",
      [admin],
    )
  ).rows[0];
  if (existing) {
    assert.ok(
      await verifyPassword(adminPassword, existing.password_hash),
      "Lab admin account belongs to another setup",
    );
  } else {
    await pool.query("INSERT INTO users(username,password_hash,role) VALUES ($1,$2,'admin')", [
      admin,
      await hashPassword(adminPassword),
    ]);
  }
  const response = await submit("/login", "username", { username: admin, password: adminPassword });
  assert.equal(response.status, 303, "Login should redirect");
  assert.equal(response.headers.get("location"), "/dashboard");
  cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith("syslog_shadow_session="))
    ?.split(";")[0];
  assert.ok(cookie, "Login must issue a session");
  assert.match(await getPage("/dashboard"), /Device health|SNMPv3|Dashboard/i);
  console.log("PASS dashboard login and authenticated session");
}

async function findDevice(fixture) {
  const { rows } = await pool.query(
    `SELECT id, name, snmp_host, snmp_port, snmp_auth_secret_encrypted, snmp_privacy_secret_encrypted
    FROM devices WHERE ip_address=$1::inet`,
    [fixture.ipAddress],
  );
  return rows[0];
}

async function registerDevice(fixture) {
  let row = await findDevice(fixture);
  if (!row) {
    const response = await submit("/dashboard/devices/new", "snmpUsername", {
      ...fixture,
      snmpEnabled: "on",
      snmpHost: "snmp-agent",
      snmpPort: "161",
      deviceType: "linux_server",
      pollIntervalSeconds: "15",
      securityLevel: "authPriv",
      authProtocol: "sha256",
      privacyProtocol: "aes",
      snmpUsername: securityName,
      privacySecret: priv,
    });
    assert.equal(response.status, 303, "Device registration should redirect");
    assert.equal(response.headers.get("location"), "/dashboard/devices");
    console.log(`PASS registered ${fixture.name} via the dashboard form`);
    row = await findDevice(fixture);
  } else {
    console.log(`Using existing lab fixture ${fixture.name}`);
  }
  assert.ok(row, "Registration must create a device");
  assert.equal(row.name, fixture.name);
  assert.equal(row.snmp_host, "snmp-agent");
  assert.equal(row.snmp_port, 161);
  for (const [ciphertext, expected] of [
    [row.snmp_auth_secret_encrypted, fixture.authSecret],
    [row.snmp_privacy_secret_encrypted, priv],
  ]) {
    assert.ok(
      ciphertext?.startsWith("v1.") && ciphertext !== expected,
      "Expected stored ciphertext",
    );
    assert.ok(decryptSecret(ciphertext, key) === expected, "Credential decryption mismatch");
  }
  console.log(`PASS encrypted PostgreSQL storage for ${fixture.name}`);
  return row.id;
}

async function waitFor(description, read, accept) {
  for (let attempt = 0; attempt < 75; attempt++) {
    const row = await read();
    if (row && accept(row)) {
      console.log(`PASS ${description} ${JSON.stringify(row)}`);
      return row;
    }
    await delay(1000);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

async function pollState(fixture) {
  const { rows } = await pool.query(
    `SELECT status, hostname, sys_description, snmp_transport_status AS transport,
      snmp_authentication_status AS authentication, snmp_metric_status AS metrics,
      poll_failure_code AS failure, last_poll_at::text,
      EXISTS (SELECT 1 FROM poll_samples s WHERE s.device_id=d.id AND s.interface_id IS NULL
        AND s.sampled_at=d.last_poll_at AND s.uptime_ticks > 0) AS system_sample,
      EXISTS (SELECT 1 FROM poll_samples s JOIN interfaces i ON i.id=s.interface_id
        WHERE s.device_id=d.id AND s.sampled_at=d.last_poll_at AND i.name IS NOT NULL
          AND s.in_counter_bits=64 AND s.out_counter_bits=64 AND s.in_octets IS NOT NULL
          AND s.out_octets IS NOT NULL AND s.in_counter_observed_at IS NOT NULL
          AND s.out_counter_observed_at IS NOT NULL) AS counter64_sample
    FROM devices d WHERE ip_address=$1::inet`,
    [fixture.ipAddress],
  );
  return rows[0];
}

const healthy = (row) =>
  row.status === "up" &&
  row.hostname === "snmp-agent" &&
  row.sys_description === "Debian Net-SNMP Docker integration test agent" &&
  row.transport === "reachable" &&
  row.authentication === "authenticated" &&
  row.system_sample &&
  row.counter64_sample;

async function checkDashboard(id) {
  const page = await getPage(`/dashboard/devices/${id}`);
  for (const pattern of [
    /SNMP Lab Agent/,
    /SNMP status/,
    />Online</,
    /Debian Net-SNMP Docker integration test agent/,
    /Interfaces and traffic/,
    /\beth0\b|\blo\b/,
    /Uptime/i,
  ])
    assert.ok(pattern.test(page), `Dashboard missing ${pattern}`);
  assert.ok(!page.includes(auth) && !page.includes(priv), "Dashboard exposed SNMP credentials");
  console.log("PASS dashboard device status, system and interface metrics");
}

try {
  const migration = (
    await pool.query("SELECT count(*)::int AS applied FROM drizzle.__drizzle_migrations")
  ).rows[0];
  assert.ok(migration.applied >= 6, "Phase 4 migration is required");
  if (phase === "initial") {
    await logIn();
    const id = await registerDevice(good);
    await registerDevice(bad);
    await waitFor(
      "poller decrypted credentials and persisted system and Counter64 samples",
      () => pollState(good),
      healthy,
    );
    await waitFor(
      "incorrect authentication passphrase rejected",
      () => pollState(bad),
      (row) =>
        row.status === "down" &&
        row.transport === "reachable" &&
        ["unknown", "failed"].includes(row.authentication) &&
        ["authentication", "request_timeout", "poll_timeout"].includes(row.failure) &&
        !row.system_sample &&
        !row.counter64_sample,
    );
    await checkDashboard(id);
  } else if (phase === "down") {
    await waitFor(
      "agent unreachable after stop",
      () => pollState(good),
      (row) =>
        row.status === "down" && row.transport === "unreachable" && row.metrics === "unavailable",
    );
  } else if (phase === "recovered") {
    await waitFor("poller recovered after agent recreation", () => pollState(good), healthy);
  } else {
    throw new Error("Expected phase initial, down or recovered");
  }
} finally {
  await pool.end();
}
