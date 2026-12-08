import assert from "node:assert/strict";
import { createSocket, type Socket } from "node:dgram";
import { once } from "node:events";
import { createRequire } from "node:module";
import { type TestContext, test } from "node:test";
import {
  AuthProtocols,
  ErrorStatus,
  MaxAccess,
  MibProviderType,
  ObjectType,
  PrivProtocols,
  SecurityLevel,
  type User,
} from "net-snmp";
import { pollDevice, type SnmpDeviceConfig, type SnmpV3DeviceConfig } from "./client.ts";
import { hostOids, interfaceOids } from "./metrics.ts";

interface Agent {
  getAuthorizer(): { addUser(user: User): void; addCommunity(community: string): void };
  getMib(): {
    setScalarValue(name: string, value: string | number): void;
    addTableRow(name: string, row: (number | string | Buffer)[]): void;
  };
  registerProvider(provider: Record<string, unknown>): void;
  getBulkRequest(
    socket: Socket,
    request: { pdu: { varbinds: { oid: string }[] } },
    peer: unknown,
  ): void;
  close(callback: () => void): void;
}

const { createAgent } = createRequire(import.meta.url)("net-snmp") as {
  createAgent(options: Record<string, unknown>, callback: (error: Error | null) => void): Agent;
};
const host = "127.0.0.1";
const authKey = "poller-test-auth";
const privacyKey = "poller-test-privacy";
const readOnlyCommunity = "poller-v2c-test";

async function listen(socket: Socket): Promise<number> {
  socket.bind(0, host);
  await once(socket, "listening");
  return socket.address().port;
}

async function startAgent(
  t: TestContext,
  { hangCounters = false, rejectScalars = false, topologyOnly = false } = {},
): Promise<number> {
  const reserved = createSocket("udp4");
  const port = await listen(reserved);
  await new Promise<void>((resolve) => reserved.close(resolve));

  const socket = createSocket("udp4");
  const listening = once(socket, "listening");
  const agent = createAgent(
    { address: host, port, dgramModule: { createSocket: () => socket } },
    () => {},
  );
  if (hangCounters) {
    const reply = agent.getBulkRequest.bind(agent);
    agent.getBulkRequest = (socket, request, peer) => {
      const oid = request.pdu.varbinds[0]?.oid;
      if (oid !== interfaceOids.in64 && oid !== interfaceOids.out64) reply(socket, request, peer);
    };
  }
  t.after(() => new Promise<void>((resolve) => agent.close(resolve)));
  agent.getAuthorizer().addCommunity(readOnlyCommunity);
  agent.getAuthorizer().addUser({
    name: "auth-user",
    authProtocol: AuthProtocols.sha256,
    authKey,
    level: SecurityLevel.authNoPriv,
  });
  agent.getAuthorizer().addUser({
    name: "priv-user",
    authProtocol: AuthProtocols.sha512,
    authKey,
    level: SecurityLevel.authPriv,
    privProtocol: PrivProtocols.aes,
    privKey: privacyKey,
  });

  const mib = agent.getMib();
  for (const [name, oid, scalarType, value] of [
    ["sysName", "1.3.6.1.2.1.1.5", ObjectType.OctetString, "test-router"],
    ["sysUpTime", "1.3.6.1.2.1.1.3", ObjectType.TimeTicks, 6000],
    ["ifNumber", "1.3.6.1.2.1.2.1", ObjectType.Integer, 1],
  ] as const) {
    if (topologyOnly && name !== "ifNumber") continue;
    agent.registerProvider({
      name,
      oid,
      type: MibProviderType.Scalar,
      scalarType,
      maxAccess: MaxAccess["read-only"],
      ...(name === "sysName" && rejectScalars
        ? {
            handler: (request: { done(error: object): void }) =>
              request.done({
                errorStatus: ErrorStatus.NoAccess,
                type: ObjectType.Null,
                value: null,
              }),
          }
        : {}),
    });
    mib.setScalarValue(name, value);
  }

  function registerTable(
    name: string,
    oid: string,
    columns: [number, string, ObjectType][],
    row: (number | string | Buffer)[],
    tableAugments?: string,
  ) {
    agent.registerProvider({
      name,
      oid,
      type: MibProviderType.Table,
      maxAccess: MaxAccess["not-accessible"],
      tableColumns: columns.map(([number, name, type]) => ({
        number,
        name,
        type,
        maxAccess: MaxAccess["read-only"],
      })),
      tableIndex: [{ columnName: columns[0]?.[1] }],
      tableAugments,
    });
    mib.addTableRow(name, row);
  }
  registerTable(
    "ifTable",
    "1.3.6.1.2.1.2.2.1",
    [
      [1, "ifIndex", ObjectType.Integer],
      [2, "ifDescr", ObjectType.OctetString],
      [7, "ifAdminStatus", ObjectType.Integer],
      [8, "ifOperStatus", ObjectType.Integer],
      [9, "ifLastChange", ObjectType.TimeTicks],
    ],
    [4, "uplink", 1, 1, 100],
  );
  if (topologyOnly) {
    await listening;
    return port;
  }
  registerTable(
    "ifXTable",
    "1.3.6.1.2.1.31.1.1.1",
    [
      [1, "ifName", ObjectType.OctetString],
      [6, "ifHCInOctets", ObjectType.Counter64],
      [10, "ifHCOutOctets", ObjectType.Counter64],
      [15, "ifHighSpeed", ObjectType.Gauge],
      [19, "ifCounterDiscontinuityTime", ObjectType.TimeTicks],
    ],
    [
      4,
      "uplink",
      Buffer.from("0020000000000001", "hex"),
      Buffer.from("0020000000000002", "hex"),
      1000,
      0,
    ],
    "ifTable",
  );
  registerTable(
    "cpu",
    hostOids.cpu.slice(0, -2),
    [
      [1, "cpuIndex", ObjectType.Integer],
      [2, "cpuLoad", ObjectType.Integer],
    ],
    [1, 17],
  );
  registerTable(
    "storage",
    hostOids.storage,
    [
      [1, "storageIndex", ObjectType.Integer],
      [2, "storageType", ObjectType.OID],
      [4, "allocationUnits", ObjectType.Integer],
      [5, "size", ObjectType.Integer],
      [6, "used", ObjectType.Integer],
    ],
    [1, "1.3.6.1.2.1.25.2.1.2", 4096, 4, 2],
  );
  mib.addTableRow("storage", [2, "1.3.6.1.2.1.25.2.1.4", 1024, 1000, 500]);
  await listening;
  return port;
}

function config(port: number): SnmpV3DeviceConfig {
  return {
    host,
    port,
    authKey,
    username: "auth-user",
    securityLevel: "authNoPriv",
    authProtocol: "sha256",
  };
}

test("polls an SNMPv2c agent for system, interface and exact Counter64 data", async (t) => {
  const port = await startAgent(t);
  const data = await pollDevice({ host, port, version: "v2c", community: readOnlyCommunity });
  assert.equal(data.authenticationStatus, "not_applicable");
  assert.equal(data.sysName, "test-router");
  assert.equal(data.uptimeTicks, 6000n);
  assert.equal(data.metricStatus, "available");
  assert.equal(data.cpuPercent, 17);
  assert.deepEqual(data.inventoryIndexes, [4]);
  const [uplink] = data.interfaces;
  assert.ok(uplink);
  assert.equal(uplink.adminStatus, 1);
  assert.equal(uplink.operStatus, 1);
  assert.equal(uplink.inOctets, 9_007_199_254_740_993n);
  assert.equal(uplink.outOctets, 9_007_199_254_740_994n);
  assert.ok(uplink.inObservedAt instanceof Date);
  assert.ok(uplink.outObservedAt instanceof Date);
  assert.deepEqual(data.warnings, []);
});

test("classifies a silently rejected SNMPv2c community as a timeout", async (t) => {
  const port = await startAgent(t);
  await assert.rejects(
    pollDevice(
      { host, port, version: "v2c", community: "unregistered-community" },
      { timeoutMs: 100, retries: 0 },
    ),
    {
      code: "request_timeout",
      transportStatus: "unreachable",
      authenticationStatus: "not_applicable",
      message: "request_timeout",
    },
  );
});

test("retains SNMPv2c metrics when the agent rejects the scalar GET", async (t) => {
  const port = await startAgent(t, { rejectScalars: true });
  const data = await pollDevice({ host, port, version: "v2c", community: readOnlyCommunity });
  assert.equal(data.authenticationStatus, "not_applicable");
  assert.equal(data.metricStatus, "partial");
  assert.deepEqual(data.warnings, [{ code: "response" }]);
  assert.equal(data.sysName, null);
  assert.equal(data.cpuPercent, 17);
  assert.deepEqual(data.inventoryIndexes, [4]);
});

test("a silent SNMPv2c endpoint reaches the poll deadline without inferring authentication failure", async (t) => {
  const socket = createSocket("udp4");
  const port = await listen(socket);
  t.after(() => new Promise<void>((resolve) => socket.close(resolve)));
  await assert.rejects(
    pollDevice(
      { host, port, version: "v2c", community: readOnlyCommunity },
      { timeoutMs: 1000, pollTimeoutMs: 50 },
    ),
    {
      code: "poll_timeout",
      transportStatus: "unreachable",
      authenticationStatus: "not_applicable",
    },
  );
});

test("SNMPv2c keeps valid scalars and interface state when counter requests time out", async (t) => {
  const port = await startAgent(t, { hangCounters: true });
  const data = await pollDevice(
    { host, port, version: "v2c", community: readOnlyCommunity },
    { timeoutMs: 100, retries: 0, pollTimeoutMs: 600 },
  );
  assert.equal(data.authenticationStatus, "not_applicable");
  assert.equal(data.metricStatus, "partial");
  assert.equal(data.uptimeTicks, 6000n);
  assert.equal(data.interfaces[0]?.operStatus, 1);
  assert.equal(data.interfaces[0]?.inOctets, null);
  assert.ok(data.warnings.some(({ code }) => code === "request_timeout"));
});

test("SNMPv2c reports a topology-only response as partial data", async (t) => {
  const port = await startAgent(t, { topologyOnly: true });
  const data = await pollDevice({ host, port, version: "v2c", community: readOnlyCommunity });
  assert.equal(data.metricStatus, "partial");
  assert.equal(data.sysName, null);
  assert.equal(data.cpuPercent, null);
  assert.deepEqual(data.inventoryIndexes, [4]);
  assert.equal(data.interfaces[0]?.adminStatus, 1);
  assert.equal(data.interfaces[0]?.inOctets, null);
});

test("polls an SNMPv3 agent in authNoPriv and authPriv and preserves Counter64", async (t) => {
  const port = await startAgent(t);
  for (const device of [
    config(port),
    {
      ...config(port),
      username: "priv-user",
      securityLevel: "authPriv",
      authProtocol: "sha512",
      privacyProtocol: "aes",
      privacyKey,
    },
  ] satisfies SnmpDeviceConfig[]) {
    const data = await pollDevice(device, { requestConcurrency: 2 });
    assert.equal(data.authenticationStatus, "authenticated");
    assert.equal(data.sysName, "test-router");
    assert.equal(data.sysDescr, null);
    assert.equal(data.uptimeTicks, 6000n);
    assert.deepEqual(data.inventoryIndexes, [4]);
    assert.equal(data.interfaces[0]?.inOctets, 9_007_199_254_740_993n);
    assert.equal(data.interfaces[0]?.outOctets, 9_007_199_254_740_994n);
    assert.ok(data.interfaces[0]?.inObservedAt instanceof Date);
    assert.equal(data.metricStatus, "available");
    assert.equal(data.cpuPercent, 17);
    assert.deepEqual(data.memory, { totalBytes: 16384n, usedBytes: 8192n });
    assert.equal(data.disks[0]?.usedBytes, 512_000n);
    assert.deepEqual(data.warnings, []);
  }
});

test("classifies a real SNMPv3 authentication report without leaking the credentials", async (t) => {
  const port = await startAgent(t);
  const unknown = { ...config(port), username: "unregistered-test-user" };
  await assert.rejects(pollDevice(unknown, { pollTimeoutMs: 1000 }), {
    code: "authentication",
    transportStatus: "reachable",
    authenticationStatus: "failed",
    message: "authentication",
  });
  // This agent answers discovery and drops the authenticated request when the digest differs.
  await assert.rejects(
    pollDevice(
      { ...config(port), authKey: "incorrect-poll-secret" },
      { timeoutMs: 100, retries: 0 },
    ),
    { code: "request_timeout", transportStatus: "reachable", authenticationStatus: "unknown" },
  );
});

test("times out a silent endpoint and cancels active SNMP requests on shutdown", async (t) => {
  const socket = createSocket("udp4");
  const port = await listen(socket);
  t.after(() => new Promise<void>((resolve) => socket.close(resolve)));
  await assert.rejects(
    pollDevice(config(port), { timeoutMs: 1000, retries: 4, pollTimeoutMs: 50 }),
    { code: "poll_timeout", transportStatus: "unreachable", authenticationStatus: "unknown" },
  );
  const shutdown = new AbortController();
  const pending = pollDevice(config(port), {
    signal: shutdown.signal,
    timeoutMs: 1000,
    retries: 4,
  });
  await once(socket, "message");
  const reason = new Error("test_shutdown");
  shutdown.abort(reason);
  await assert.rejects(pending, (error) => error === reason);
});

test("retries silent requests using exponential wait times", async (t) => {
  const socket = createSocket("udp4");
  const port = await listen(socket);
  t.after(() => new Promise<void>((resolve) => socket.close(resolve)));
  const times: number[] = [];
  socket.on("message", () => times.push(performance.now()));
  await assert.rejects(
    pollDevice(config(port), { timeoutMs: 50, retries: 2, pollTimeoutMs: 3000 }),
    { code: "request_timeout" },
  );
  const [first, second, third] = times;
  assert.equal(times.length, 3);
  assert.ok(first !== undefined && second !== undefined && third !== undefined);
  assert.ok(second - first >= 40);
  assert.ok(third - second >= 90);
});

test("preserves authenticated scalar and interface rows when requests fail later", async (t) => {
  const port = await startAgent(t, { hangCounters: true });
  const data = await pollDevice(config(port), { timeoutMs: 100, retries: 0, pollTimeoutMs: 500 });
  assert.equal(data.authenticationStatus, "authenticated");
  assert.equal(data.metricStatus, "partial");
  assert.equal(data.sysName, "test-router");
  assert.ok(
    data.warnings.some(({ code }) => code === "request_timeout" || code === "poll_timeout"),
  );
  assert.deepEqual(
    data.interfaces.map(({ index, inOctets }) => [index, inOctets]),
    [[4, null]],
  );
  assert.deepEqual(data.inventoryIndexes, [4]);
});

test("continues with accessible metrics when an authenticated agent rejects the scalar GET", async (t) => {
  const port = await startAgent(t, { rejectScalars: true });
  const data = await pollDevice(config(port));
  assert.equal(data.authenticationStatus, "authenticated");
  assert.equal(data.metricStatus, "partial");
  assert.deepEqual(data.warnings, [{ code: "response" }]);
  assert.equal(data.sysName, null);
  assert.equal(data.cpuPercent, 17);
  assert.deepEqual(data.inventoryIndexes, [4]);
});
