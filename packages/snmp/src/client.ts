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
import { objectId, textValue, unsignedValue } from "./varbinds.ts";

export type { InterfaceMetric } from "./metrics.ts";

const systemOids = {
  name: "1.3.6.1.2.1.1.5.0",
  description: "1.3.6.1.2.1.1.1.0",
  object: "1.3.6.1.2.1.1.2.0",
  uptime: "1.3.6.1.2.1.1.3.0",
  hostUptime: "1.3.6.1.2.1.25.1.1.0",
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
}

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
  warnings: string[];
}

export class SnmpPollError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : "SNMP system request failed", { cause });
    this.name = "SnmpPollError";
  }
}

function createUser(config: SnmpDeviceConfig): snmp.User {
  if (
    !config.username ||
    !config.authKey ||
    !authProtocols.includes(config.authProtocol) ||
    (config.securityLevel !== "authPriv" && config.securityLevel !== "authNoPriv")
  )
    throw new Error("Invalid SNMPv3 authentication settings");

  const authentication = {
    name: config.username,
    authProtocol: snmp.AuthProtocols[config.authProtocol],
    authKey: config.authKey,
  };
  if (config.securityLevel === "authNoPriv")
    return { ...authentication, level: snmp.SecurityLevel.authNoPriv };

  if (!config.privacyKey || (config.privacyProtocol && config.privacyProtocol !== "aes"))
    throw new Error("Invalid SNMPv3 privacy settings");
  return {
    ...authentication,
    level: snmp.SecurityLevel.authPriv,
    privProtocol: snmp.PrivProtocols.aes,
    privKey: config.privacyKey,
  };
}

function request<T>(
  signal: AbortSignal,
  send: (resolve: (value: T) => void, reject: (error: unknown) => void) => void,
): Promise<T> {
  let abort: (() => void) | undefined;
  const pending = new Promise<T>((resolve, reject) => {
    signal.throwIfAborted();
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    send(resolve, reject);
  });
  return pending.finally(() => {
    if (abort) signal.removeEventListener("abort", abort);
  });
}

function read(session: snmp.Session, oids: string[], signal: AbortSignal): Promise<snmp.Varbind[]> {
  return request(signal, (resolve, reject) => {
    session.get(oids, (error, varbinds) => {
      if (error) reject(error);
      else if (varbinds?.length) resolve(varbinds);
      else reject(new Error("SNMP response is empty"));
    });
  });
}

async function collectSubtrees(
  session: snmp.Session,
  roots: string[],
  concurrency: number,
  signal: AbortSignal,
  values: Map<string, snmp.Varbind>,
  warnings: string[],
): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, roots.length) }, async () => {
      while (!signal.aborted) {
        const oid = roots[next++];
        if (!oid) return;
        try {
          await request<void>(signal, (resolve, reject) => {
            session.subtree(
              oid,
              15,
              (varbinds) => {
                for (const value of varbinds) {
                  if (!snmp.isVarbindError(value) && value.oid.startsWith(`${oid}.`))
                    values.set(value.oid, value);
                }
              },
              (error) => (error ? reject(error) : resolve(undefined)),
            );
          });
        } catch (error) {
          if (!signal.aborted)
            warnings.push(`${oid}: ${error instanceof Error ? error.message : "request failed"}`);
        }
      }
    }),
  );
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
    throw new Error("Invalid SNMP poll options");

  const session = snmp.createV3Session(config.host, createUser(config), {
    port: config.port ?? 161,
    transport: isIP(config.host) === 6 ? "udp6" : "udp4",
    timeout: timeoutMs,
    retries,
    backwardsGetNexts: false,
    reportOidMismatchErrors: true,
  });
  const warnings: string[] = [];
  // The library emits decode errors separately from request callbacks.
  session.on("error", (error) => {
    const warning = `SNMP response: ${error.message}`;
    if (!warnings.includes(warning) && warnings.length < 20) warnings.push(warning);
  });
  const deadline = new AbortController();
  const timer = setTimeout(() => {
    const error = new Error(`SNMP poll exceeded ${pollTimeoutMs} ms`);
    warnings.push(error.message);
    deadline.abort(error);
    session.cancelRequests(error);
  }, pollTimeoutMs);

  try {
    // Complete SNMPv3 engine discovery before sending concurrent requests.
    const result = await read(session, Object.values(systemOids), deadline.signal).catch(
      (error: unknown) => {
        throw new SnmpPollError(error);
      },
    );
    const sampledAt = new Date();
    const system = new Map(result.map((value) => [value.oid, value]));
    const values = new Map<string, snmp.Varbind>();
    const collect = (roots: string[]) =>
      collectSubtrees(session, roots, requestConcurrency, deadline.signal, values, warnings);
    await collect([hostOids.cpu, hostOids.storage, ...Object.values(interfaceOids)]);

    const fallback: string[] = [];
    const interfaces = interfaceMetrics(values);
    const { memory, disks } = storageMetrics(values);
    const cpu = cpuPercent(values);
    const sysObjectId = objectId(system.get(systemOids.object));
    if (sysObjectId?.startsWith("1.3.6.1.4.1.9.")) {
      if (cpu === null) fallback.push(hostOids.ciscoCpu);
      if (!memory) fallback.push(hostOids.ciscoMemory);
    }
    const needsIn32 = !interfaces.length || interfaces.some((iface) => iface.inOctets === null);
    const needsOut32 = !interfaces.length || interfaces.some((iface) => iface.outOctets === null);
    if (needsIn32) fallback.push(legacyInterfaceOids.in32);
    if (needsOut32) fallback.push(legacyInterfaceOids.out32);
    if (needsIn32 || needsOut32 || interfaces.some((iface) => iface.speedBps === null))
      fallback.push(legacyInterfaceOids.speed);
    await collect(fallback);

    return {
      sampledAt,
      sysName: textValue(system.get(systemOids.name)),
      sysDescr: textValue(system.get(systemOids.description)),
      uptimeTicks: unsignedValue(system.get(systemOids.uptime), snmp.ObjectType.TimeTicks),
      hostUptimeTicks: unsignedValue(system.get(systemOids.hostUptime), snmp.ObjectType.TimeTicks),
      cpuPercent: cpu ?? cpuPercent(values),
      memory: memory ?? ciscoMemory(values),
      disks,
      interfaces: fallback.length ? interfaceMetrics(values) : interfaces,
      warnings,
    };
  } finally {
    clearTimeout(timer);
    session.close();
  }
}
