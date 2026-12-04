import { postgresErrorCode } from "@syslog/database/pool";
import { startCollector } from "./collector.js";
import { collectorConfig } from "./config.js";
import { logCollector } from "./logging.js";

async function main(): Promise<void> {
  let config: ReturnType<typeof collectorConfig>;
  try {
    config = collectorConfig();
  } catch (error) {
    logCollector("error", "invalid_collector_config", {
      reason: error instanceof Error ? error.message : "unknown",
    });
    process.exitCode = 1;
    return;
  }

  const collector = await startCollector(config);
  let stopping = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (stopping) return;
    stopping = true;
    logCollector("info", "shutdown_requested", { signal });
    void collector
      .close()
      .catch((error: unknown) => {
        logCollector("error", "shutdown_failed", { code: postgresErrorCode(error) });
        process.exitCode = 1;
      })
      .finally(() => {
        process.off("SIGINT", shutdown);
        process.off("SIGTERM", shutdown);
      });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

void main().catch((error: unknown) => {
  logCollector("error", "collector_start_failed", { code: postgresErrorCode(error) });
  process.exitCode = 1;
});
