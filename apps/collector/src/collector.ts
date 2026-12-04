import { createSocket } from "node:dgram";
import { once } from "node:events";
import { createPgPool, postgresErrorCode } from "@syslog/database/pool";
import type { CollectorConfig } from "./config.js";
import { type CollectorLog, logCollector } from "./logging.js";
import { storeBatch } from "./syslog/ingest.js";
import { IngestionQueue } from "./syslog/queue.js";

export async function startCollector(config: CollectorConfig, log: CollectorLog = logCollector) {
  // This collector writes one batch at a time, so it needs only one database connection.
  const pool = createPgPool("collector", {
    max: 1,
    connectionTimeoutMillis: Math.min(2000, config.dbTimeoutMs),
    statement_timeout: config.dbTimeoutMs,
    query_timeout: config.dbTimeoutMs + 1000,
  });
  const queue = new IngestionQueue(
    config.queue,
    config.maxMessageBytes,
    config.legacyOffsetMinutes,
    (rows) => storeBatch(pool, rows),
    log,
  );
  const server = createSocket("udp4");
  server.on("error", (error) => log("error", "udp_error", { code: postgresErrorCode(error) }));
  server.on("message", (payload, peer) =>
    queue.admit({
      payload,
      receivedAt: new Date(),
      sourceIp: peer.address,
      sourcePort: peer.port,
    }),
  );

  try {
    const listening = once(server, "listening");
    server.bind(config.port, config.host);
    await listening;
  } catch (error) {
    try {
      server.close();
    } catch {
      // A failed bind may already have closed the handle.
    }
    await pool.end();
    throw error;
  }

  let receiveBufferBytes: number | undefined;
  try {
    server.setRecvBufferSize(config.receiveBufferBytes);
    receiveBufferBytes = server.getRecvBufferSize();
  } catch {
    log("warn", "udp_receive_buffer_unavailable");
  }
  const address = server.address();
  log("info", "udp_listening", {
    address: address.address,
    port: address.port,
    receiveBufferBytes,
  });
  const metrics = setInterval(
    () => log("info", "ingestion_metrics", queue.snapshot()),
    config.metricsIntervalMs,
  );

  let closeTask: Promise<void> | undefined;
  return {
    address,
    snapshot: () => queue.snapshot(),
    close() {
      closeTask ??= (async () => {
        clearInterval(metrics);
        const [, socket] = await Promise.allSettled([
          queue.drain(config.shutdownTimeoutMs),
          new Promise<void>((resolve) => server.close(resolve)),
        ]);
        await pool.end();
        if (socket.status === "rejected") throw socket.reason;
        log("info", "shutdown_completed", queue.snapshot());
      })();
      return closeTask;
    },
  };
}
