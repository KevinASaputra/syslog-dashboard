import { setTimeout as delay } from "node:timers/promises";
import { credentialKeyFromEnvironment } from "@syslog/core/credentials";
import { createPgPool, postgresErrorCode } from "@syslog/database/pool";
import { integerEnvironment, PollerConfigurationError } from "./config.js";
import { logPoller, PollScheduler } from "./scheduler.js";

async function main(): Promise<void> {
  const interval = integerEnvironment("POLL_SCAN_INTERVAL_MS", 5_000, 1, 60_000);
  const batchSize = integerEnvironment("POLL_BATCH_SIZE", 25, 1, 1_000);
  const concurrency = integerEnvironment("POLL_CONCURRENCY", 5, 1, 100);
  const baseMs = integerEnvironment("POLL_RETRY_BASE_MS", 5_000, 1, 300_000);
  const maxMs = integerEnvironment("POLL_RETRY_MAX_MS", 300_000, baseMs, 3_600_000);
  const snmp = {
    timeoutMs: integerEnvironment("SNMP_TIMEOUT_MS", 3000, 1, 60_000),
    retries: integerEnvironment("SNMP_RETRIES", 1, 0, 5),
    requestConcurrency: integerEnvironment("SNMP_REQUEST_CONCURRENCY", 3, 1, 10),
    pollTimeoutMs: integerEnvironment("SNMP_POLL_TIMEOUT_MS", 45_000, 1, 300_000),
  };
  let key: Buffer;
  try {
    key = credentialKeyFromEnvironment();
  } catch {
    throw new PollerConfigurationError("SNMP_CREDENTIAL_KEY");
  }
  const pool = createPgPool("poller", {
    max: Math.min(concurrency, 10),
    statement_timeout: 10_000,
    query_timeout: 12_000,
    idle_in_transaction_session_timeout: 15_000,
  });
  const scheduler = new PollScheduler(pool, key, {
    batchSize,
    concurrency,
    retry: { baseMs, maxMs },
    snmp,
  });
  const shutdown = new AbortController();
  const stop = (signal: NodeJS.Signals) => {
    if (shutdown.signal.aborted) return;
    logPoller("info", "shutdown_requested", { signal });
    shutdown.abort();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    while (!shutdown.signal.aborted) {
      try {
        await scheduler.runCycle(shutdown.signal);
      } catch (error) {
        logPoller("error", "poll_cycle_failed", { code: postgresErrorCode(error) });
      }
      if (!shutdown.signal.aborted)
        await delay(interval, undefined, { signal: shutdown.signal }).catch((error: unknown) => {
          if (!shutdown.signal.aborted) throw error;
        });
    }
  } finally {
    await pool.end();
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    logPoller("info", "shutdown_completed");
  }
}

void main().catch((error: unknown) => {
  if (error instanceof PollerConfigurationError)
    logPoller("error", "invalid_configuration", { setting: error.setting });
  else logPoller("error", "poller_stopped", { code: postgresErrorCode(error) });
  process.exitCode = 1;
});
