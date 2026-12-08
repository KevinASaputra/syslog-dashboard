import { decryptSecret } from "@syslog/core/credentials";
import { postgresErrorCode } from "@syslog/database/pool";
import {
  pollDevice,
  type SnmpDeviceConfig,
  SnmpPollError,
  type SnmpPollOptions,
} from "@syslog/snmp/client";
import type { Pool } from "pg";
import { claimDevices, type PollableDevice, releasePolls } from "./leases.js";
import { type PollOutcome, savePoll } from "./persistence.js";

export interface PollSchedulerOptions {
  batchSize: number;
  concurrency: number;
  retry: { baseMs: number; maxMs: number };
  snmp: SnmpPollOptions & { pollTimeoutMs: number };
}

export function logPoller(
  level: "info" | "warn" | "error",
  event: string,
  fields: Record<string, unknown> = {},
): void {
  console[level](
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      service: "poller",
      event,
      ...fields,
    }),
  );
}

function deviceConfig(device: PollableDevice, key: Buffer): SnmpDeviceConfig {
  const {
    snmp_host,
    snmp_port,
    snmp_version,
    snmp_community_encrypted,
    snmp_username,
    snmp_security_level,
    snmp_auth_protocol,
    snmp_auth_secret_encrypted,
    snmp_privacy_protocol,
    snmp_privacy_secret_encrypted,
  } = device;
  const endpoint = { host: snmp_host, port: snmp_port };
  try {
    if (snmp_version === "v2c") {
      if (!snmp_community_encrypted) throw new SnmpPollError("configuration");
      return {
        ...endpoint,
        version: "v2c",
        community: decryptSecret(snmp_community_encrypted, key),
      };
    }
    if (
      snmp_version !== "v3" ||
      !snmp_username ||
      !snmp_security_level ||
      !snmp_auth_protocol ||
      !snmp_auth_secret_encrypted
    )
      throw new SnmpPollError("configuration");
    return {
      ...endpoint,
      version: "v3",
      username: snmp_username,
      securityLevel: snmp_security_level,
      authProtocol: snmp_auth_protocol,
      authKey: decryptSecret(snmp_auth_secret_encrypted, key),
      ...(snmp_security_level === "authPriv" && snmp_privacy_secret_encrypted
        ? {
            privacyProtocol: snmp_privacy_protocol ?? "aes",
            privacyKey: decryptSecret(snmp_privacy_secret_encrypted, key),
          }
        : {}),
    };
  } catch {
    throw new SnmpPollError(
      "configuration",
      "unknown",
      snmp_version === "v2c" ? "not_applicable" : "unknown",
    );
  }
}

export class PollScheduler {
  constructor(
    private readonly pool: Pool,
    private readonly key: Buffer,
    private readonly options: PollSchedulerOptions,
    private readonly poll: typeof pollDevice = pollDevice,
  ) {}

  async runCycle(signal: AbortSignal): Promise<number> {
    let claimed = 0;
    while (!signal.aborted && claimed < this.options.batchSize) {
      const limit = Math.min(this.options.concurrency, this.options.batchSize - claimed);
      // Claim only work that can start now. Reserve time to persist the result after the SNMP deadline.
      const leaseMs = this.options.snmp.pollTimeoutMs + 30_000;
      const latestNetworkEnd = performance.now() + leaseMs - 15_000;
      const devices = await claimDevices(this.pool, limit, leaseMs);
      claimed += devices.length;
      await Promise.all(devices.map((device) => this.runDevice(device, signal, latestNetworkEnd)));
      if (signal.aborted) await releasePolls(this.pool, devices);
      if (devices.length < limit) break;
    }
    return claimed;
  }

  private async runDevice(
    device: PollableDevice,
    signal: AbortSignal,
    latestNetworkEnd: number,
  ): Promise<void> {
    const started = performance.now();
    try {
      let outcome: PollOutcome;
      try {
        signal.throwIfAborted();
        const config = deviceConfig(device, this.key);
        const pollTimeoutMs = Math.min(
          this.options.snmp.pollTimeoutMs,
          Math.floor(latestNetworkEnd - performance.now()),
        );
        if (pollTimeoutMs < 1) {
          await releasePolls(this.pool, [device]);
          return;
        }
        outcome = {
          data: await this.poll(config, { ...this.options.snmp, pollTimeoutMs, signal }),
        };
      } catch (error) {
        if (signal.aborted) return;
        if (!(error instanceof SnmpPollError)) {
          logPoller("error", "unexpected_poll_error", { deviceId: device.id });
          return;
        }
        outcome = { error };
      }

      if (signal.aborted) return;
      const saved = await savePoll(this.pool, device, outcome, this.options.retry);
      const common = { deviceId: device.id, durationMs: Math.round(performance.now() - started) };
      if (!saved) {
        await releasePolls(this.pool, [device]);
        logPoller("warn", "poll_discarded", common);
      } else if ("error" in outcome) {
        logPoller("warn", "poll_failed", {
          ...common,
          code: outcome.error.code,
          transport: outcome.error.transportStatus,
          authentication: outcome.error.authenticationStatus,
          metrics: "unavailable",
        });
      } else {
        const { data } = outcome;
        logPoller(data.warnings.length ? "warn" : "info", "poll_completed", {
          ...common,
          transport: "reachable",
          authentication: data.authenticationStatus,
          metrics: data.metricStatus,
          interfaceCount: data.interfaces.length,
          inventoryComplete: data.inventoryIndexes !== null,
          warnings: data.warnings,
        });
      }
    } catch (error) {
      // An unreleased lease expires if PostgreSQL is unavailable during completion.
      logPoller("error", "poll_database_error", {
        deviceId: device.id,
        code: postgresErrorCode(error),
      });
    }
  }
}
