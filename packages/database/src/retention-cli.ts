import { createPgPool, postgresErrorCode } from "./pool.js";
import { retentionConfig, runRetention } from "./retention.js";

function announce(event: string, fields: Record<string, unknown> = {}) {
  console.info(JSON.stringify({ service: "database-retention", event, ...fields }));
}

async function main() {
  let config: ReturnType<typeof retentionConfig>;
  try {
    config = retentionConfig(process.argv.slice(2));
  } catch (error) {
    announce("invalid_config", { reason: error instanceof Error ? error.message : "invalid" });
    process.exitCode = 1;
    return;
  }
  if (!config.jobs.length) {
    announce("disabled");
    return;
  }

  const pool = createPgPool("retention", {
    max: 1,
    statement_timeout: 60_000,
    query_timeout: 65_000,
  });
  try {
    const status = await runRetention(pool, config, (result) =>
      announce("retention_result", { mode: config.mode, ...result }),
    );
    announce(status, { mode: config.mode });
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  announce("failed", { code: postgresErrorCode(error) });
  process.exitCode = 1;
});
