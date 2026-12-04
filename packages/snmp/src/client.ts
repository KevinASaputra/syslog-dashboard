import { isIP } from "node:net";
import * as snmp from "net-snmp";
import {
  type CapacityMetric,
  ciscoMemory,
  cpuPercent,
  type DiskMetric,
  hostOids,
  type InterfaceMetric,
  interfaceMetrics,
  interfaceOids,
  legacyInterfaceOids,
  storageMetrics,
} from "./metrics.ts";
import {
  type AuthenticationStatus,
  type MetricStatus,
  type PollFailure,
  request,
  requestFailure,
  SnmpPollError,
  walkSubtree,
} from "./requests.ts";
import { indexedRows, objectId, textValue, unsignedValue } from "./varbinds.ts";

export type { InterfaceMetric } from "./metrics.ts";
export {
  type AuthenticationStatus,
  type MetricStatus,
  type PollFailure,
  SnmpPollError,
  type TransportStatus,
} from "./requests.ts";

const systemOids = {
  name: "1.3.6.1.2.1.1.5.0",
  description: "1.3.6.1.2.1.1.1.0",
  object: "1.3.6.1.2.1.1.2.0",
  uptime: "1.3.6.1.2.1.1.3.0",
  hostUptime: "1.3.6.1.2.1.25.1.1.0",
  interfaceCount: "1.3.6.1.2.1.2.1.0",
};
const authProtocols = ["sha", "sha256", "sha384", "sha512"] as const;

export interface SnmpDeviceConfig {
  host: string;
  port?: number;
  username: string;
  securityLevel: "authNoPriv" | "authPriv";
  authProtocol: (typeof authProtocols)[number];
  authKey: string;
  privacyProtocol?: "aes";
  privacyKey?: string;
}

export interface SnmpPollOptions {
  timeoutMs?: number;
  retries?: number;
  requestConcurrency?: number;
  pollTimeoutMs?: number;
  signal?: AbortSignal;
}

type MetricGroup = "system" | "cpu" | "memory" | "disks" | "traffic";

export interface DevicePollResult {
  sampledAt: Date;
  sysName: string | null;
  sysDescr: string | null;
  uptimeTicks: bigint | null;
  hostUptimeTicks: bigint | null;
  cpuPercent: number | null;
  memory: CapacityMetric | null;
  disks: DiskMetric[];
  interfaces: InterfaceMetric[];
  inventoryIndexes: number[] | null;
  authenticationStatus: AuthenticationStatus;
  metricStatus: MetricStatus;
  metricObservedAt: Partial<Record<MetricGroup, Date>>;
  warnings: { code: PollFailure; oid?: string }[];
}

function createUser(config: SnmpDeviceConfig): snmp.User {
  if (
    !config.username ||
    !config.authKey ||
    !authProtocols.includes(config.authProtocol) ||
    (config.securityLevel !== "authPriv" && config.securityLevel !== "authNoPriv")
  )
    throw new SnmpPollError("configuration");

  const authentication = {
    name: config.username,
    authProtocol: snmp.AuthProtocols[config.authProtocol],
    authKey: config.authKey,
  };
  if (config.securityLevel === "authNoPriv")
    return { ...authentication, level: snmp.SecurityLevel.authNoPriv };

  if (!config.privacyKey || (config.privacyProtocol && config.privacyProtocol !== "aes"))
    throw new SnmpPollError("configuration");
  return {
    ...authentication,
    level: snmp.SecurityLevel.authPriv,
    privProtocol: snmp.PrivProtocols.aes,
    privKey: config.privacyKey,
  };
}

export async function pollDevice(
  config: SnmpDeviceConfig,
  options: number | SnmpPollOptions = {},
): Promise<DevicePollResult> {
  const {
    timeoutMs = 3000,
    retries = 1,
    requestConcurrency = 3,
    pollTimeoutMs = 45_000,
    signal: shutdown,
  } = typeof options === "number" ? { timeoutMs: options } : options;
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 2_147_483_647 ||
    !Number.isSafeInteger(retries) ||
    retries < 0 ||
    !Number.isSafeInteger(requestConcurrency) ||
    requestConcurrency < 1 ||
    !Number.isSafeInteger(pollTimeoutMs) ||
    pollTimeoutMs < 1 ||
    pollTimeoutMs > 2_147_483_647
  )
    throw new SnmpPollError("configuration");

  shutdown?.throwIfAborted();
  const session = snmp.createV3Session(config.host, createUser(config), {
    port: config.port ?? 161,
    transport: isIP(config.host) === 6 ? "udp6" : "udp4",
    timeout: timeoutMs,
    retries,
    backoff: 2,
    backwardsGetNexts: false,
    reportOidMismatchErrors: true,
  });
  let hasAuthenticatedResponse = false;
  const handleResponse = session.onSimpleGetResponse;
  session.onSimpleGetResponse = function (request, message) {
    // net-snmp verifies a digest if present. Require the requested security flags on responses.
    if (
      !message.hasAuthentication() ||
      message.msgSecurityParameters?.msgUserName !== config.username ||
      (config.securityLevel === "authPriv" && !message.hasPrivacy())
    ) {
      request.responseCb(
        new snmp.ResponseInvalidError(
          "Unexpected SNMPv3 security level",
          snmp.ResponseInvalidCode.EAuthFailure,
        ),
      );
      return;
    }
    hasAuthenticatedResponse = true;
    handleResponse.call(this, request, message);
  };
  const warnings: DevicePollResult["warnings"] = [];
  const localAbort = new AbortController();
  const signal = shutdown ? AbortSignal.any([shutdown, localAbort.signal]) : localAbort.signal;
  const timeout = new SnmpPollError("poll_timeout", "unreachable");
  const timer = setTimeout(() => localAbort.abort(timeout), pollTimeoutMs);
  session.on("error", () => {
    // Decode errors have no request identifier and may contain sensitive data.
    if (!warnings.some(({ code, oid }) => code === "response" && !oid))
      warnings.push({ code: "response" });
  });

  try {
    // Complete SNMPv3 engine discovery before sending concurrent requests.
    const { value, observedAt: sampledAt } = await request<snmp.Varbind[]>(signal, (finish) =>
      session.get(Object.values(systemOids), finish),
    ).catch((error: unknown) => {
      shutdown?.throwIfAborted();
      const failure = requestFailure(error);
      if (hasAuthenticatedResponse && failure.code === "response") {
        warnings.push({ code: failure.code });
        return { value: [], observedAt: new Date() };
      }
      // The pinned client sets this after an engine discovery report, before authentication.
      if (
        failure.transportStatus === "unreachable" &&
        "msgSecurityParameters" in session &&
        session.msgSecurityParameters
      )
        throw new SnmpPollError(failure.code, "reachable", failure.authenticationStatus);
      throw failure;
    });
    const system = new Map(value.map((varbind) => [varbind.oid, varbind]));
    const values = new Map<string, snmp.Varbind>();
    const times = new Map<string, Date>();
    const completed = new Map<string, Date>();
    const authentication = { status: "authenticated" as AuthenticationStatus };
    const collect = async (roots: string[]) => {
      let next = 0;
      await Promise.all(
        Array.from({ length: Math.min(requestConcurrency, roots.length) }, async () => {
          while (!signal.aborted) {
            const oid = roots[next++];
            if (!oid) return;
            try {
              const result = await walkSubtree(session, oid, signal, (varbind, at) => {
                values.set(varbind.oid, varbind);
                times.set(varbind.oid, at);
              });
              if (result === "complete") completed.set(oid, new Date());
            } catch (error) {
              if (signal.aborted) return;
              const failure = requestFailure(error);
              warnings.push({ code: failure.code, oid });
              if (failure.authenticationStatus === "failed") {
                authentication.status = "failed";
                localAbort.abort(failure);
              }
            }
          }
        }),
      );
    };
    await collect([...Object.values(interfaceOids), hostOids.cpu, hostOids.storage]);

    const fallback: string[] = [];
    let interfaces = interfaceMetrics(values, times);
    const storage = storageMetrics(values);
    const cpu = cpuPercent(values);
    const sysObjectId = objectId(system.get(systemOids.object));
    if (sysObjectId?.startsWith("1.3.6.1.4.1.9.")) {
      if (cpu === null) fallback.push(hostOids.ciscoCpu);
      if (!storage.memory) fallback.push(hostOids.ciscoMemory);
    }
    const interfaceCount = unsignedValue(
      system.get(systemOids.interfaceCount),
      snmp.ObjectType.Integer,
    );
    const needsIn32 =
      interfaceCount !== 0n &&
      (!interfaces.length || interfaces.some((iface) => iface.inOctets === null));
    const needsOut32 =
      interfaceCount !== 0n &&
      (!interfaces.length || interfaces.some((iface) => iface.outOctets === null));
    if (needsIn32) fallback.push(legacyInterfaceOids.in32);
    if (needsOut32) fallback.push(legacyInterfaceOids.out32);
    if (needsIn32 || needsOut32 || interfaces.some((iface) => iface.speedBps === null))
      fallback.push(legacyInterfaceOids.speed);
    await collect(fallback);
    shutdown?.throwIfAborted();
    if (signal.reason === timeout) warnings.push({ code: timeout.code });
    if (fallback.length) interfaces = interfaceMetrics(values, times);

    let inventoryIndexes: number[] | null = null;
    if (completed.has(interfaceOids.index)) {
      const indexVarbinds = [...values.values()].filter(({ oid }) =>
        oid.startsWith(`${interfaceOids.index}.`),
      );
      const indexes = indexedRows(indexVarbinds, interfaceOids.index, (varbind) =>
        unsignedValue(varbind, snmp.ObjectType.Integer),
      );
      const valid =
        indexes.size === indexVarbinds.length &&
        [...indexes].every(([index, value]) => BigInt(index) === value);
      if (
        valid &&
        (interfaceCount === null ? indexes.size > 0 : BigInt(indexes.size) === interfaceCount) &&
        interfaces.every(({ index }) => indexes.has(index))
      ) {
        inventoryIndexes = [...indexes.keys()];
      } else if (interfaces.length || (interfaceCount !== null && interfaceCount !== 0n)) {
        warnings.push({ code: "inventory_inconsistent", oid: interfaceOids.index });
      }
    }

    const sysName = textValue(system.get(systemOids.name));
    const sysDescr = textValue(system.get(systemOids.description));
    const uptimeTicks = unsignedValue(system.get(systemOids.uptime), snmp.ObjectType.TimeTicks);
    const hostUptimeTicks = unsignedValue(
      system.get(systemOids.hostUptime),
      snmp.ObjectType.TimeTicks,
    );
    const cpuPercentValue = cpu ?? cpuPercent(values);
    const memory = storage.memory ?? ciscoMemory(values);
    const metricObservedAt: DevicePollResult["metricObservedAt"] = {};
    if (sysName !== null || sysDescr !== null || uptimeTicks !== null || hostUptimeTicks !== null)
      metricObservedAt.system = sampledAt;
    const cpuAt = completed.get(cpu === null ? hostOids.ciscoCpu : hostOids.cpu);
    if (cpuPercentValue !== null && cpuAt) metricObservedAt.cpu = cpuAt;
    const memoryAt = completed.get(storage.memory ? hostOids.storage : hostOids.ciscoMemory);
    if (memory && memoryAt) metricObservedAt.memory = memoryAt;
    const disksAt = completed.get(hostOids.storage);
    if (storage.disks.length && disksAt) metricObservedAt.disks = disksAt;
    for (const iface of interfaces) {
      for (const at of [iface.inObservedAt, iface.outObservedAt]) {
        if (at && (!metricObservedAt.traffic || at > metricObservedAt.traffic))
          metricObservedAt.traffic = at;
      }
    }
    const metricsAvailable = Boolean(
      Object.keys(metricObservedAt).length ||
        cpuPercentValue !== null ||
        memory ||
        storage.disks.length,
    );
    const allAvailable =
      !warnings.length &&
      metricObservedAt.system &&
      metricObservedAt.cpu &&
      metricObservedAt.memory &&
      metricObservedAt.disks &&
      inventoryIndexes !== null &&
      interfaces.every((iface) => iface.inObservedAt && iface.outObservedAt);

    return {
      sampledAt,
      sysName,
      sysDescr,
      uptimeTicks,
      hostUptimeTicks,
      cpuPercent: cpuPercentValue,
      memory,
      disks: storage.disks,
      interfaces,
      inventoryIndexes,
      authenticationStatus: authentication.status,
      metricStatus: allAvailable ? "available" : metricsAvailable ? "partial" : "unavailable",
      metricObservedAt,
      warnings,
    };
  } finally {
    clearTimeout(timer);
    session.cancelRequests(new Error("poll_finished"));
    await new Promise<void>((resolve) => {
      session.on("close", resolve);
      session.close();
    });
  }
}
