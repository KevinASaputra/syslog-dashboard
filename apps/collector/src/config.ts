type Environment = Record<string, string | undefined>;

function integer(
  env: Environment,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[name]?.trim();
  const value = raw ? (/^-?\d+$/.test(raw) ? Number(raw) : Number.NaN) : fallback;
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new Error(`${name} must be an integer from ${min} to ${max}`);
  return value;
}

export function collectorConfig(env: Environment = process.env) {
  const get = (name: string, fallback: number, min: number, max: number) =>
    integer(env, name, fallback, min, max);
  const maxMessages = get("SYSLOG_QUEUE_MAX_MESSAGES", 8192, 1, 100_000);
  return {
    host: env.SYSLOG_HOST?.trim() || "0.0.0.0",
    port: get("SYSLOG_UDP_PORT", 5514, 1, 65_535),
    maxMessageBytes: get("SYSLOG_MAX_MESSAGE_BYTES", 65_535, 1, 65_535),
    receiveBufferBytes: get("SYSLOG_UDP_RECV_BUFFER_BYTES", 1_048_576, 8192, 16_777_216),
    metricsIntervalMs: get("SYSLOG_METRICS_INTERVAL_MS", 10_000, 100, 300_000),
    shutdownTimeoutMs: get("SYSLOG_SHUTDOWN_TIMEOUT_MS", 20_000, 100, 60_000),
    dbTimeoutMs: get("SYSLOG_DB_TIMEOUT_MS", 3000, 100, 10_000),
    legacyOffsetMinutes: get("SYSLOG_RFC3164_OFFSET_MINUTES", 0, -840, 840),
    queue: {
      maxMessages,
      maxBytes: get("SYSLOG_QUEUE_MAX_BYTES", 16_777_216, 1, 268_435_456),
      batchSize: Math.min(get("SYSLOG_BATCH_SIZE", 256, 1, 2000), maxMessages),
      batchMaxBytes: get("SYSLOG_BATCH_MAX_BYTES", 1_048_576, 65_535, 4_194_304),
      flushIntervalMs: get("SYSLOG_BATCH_FLUSH_MS", 25, 1, 5000),
      retries: get("SYSLOG_DB_RETRIES", 2, 0, 5),
    },
  };
}

export type CollectorConfig = ReturnType<typeof collectorConfig>;
