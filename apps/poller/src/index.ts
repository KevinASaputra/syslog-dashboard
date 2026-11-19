import { integerEnvironment } from "./config.js";
import { closePoller, runPollCycle } from "./scheduler.js";

const interval = integerEnvironment("POLL_SCAN_INTERVAL_MS", 5_000, 1, 60_000);
let running = false;

async function tick(): Promise<void> {
  if (running) return;
  running = true;
  try {
    await runPollCycle();
  } catch (error) {
    console.error("[poller] Cycle failed", error instanceof Error ? error.message : "unknown");
  } finally {
    running = false;
  }
}

const timer = setInterval(() => void tick(), interval);
void tick();

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  console.info(`[poller] Received ${signal}`);
  clearInterval(timer);
  while (running) await new Promise((resolve) => setTimeout(resolve, 50));
  await closePoller();
  process.exit(0);
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
