import type { Pool, PoolClient } from "pg";

const targets = [
  { table: "logs", time: "received_at", setting: "DB_RETENTION_SYSLOG_DAYS" },
  { table: "poll_samples", time: "sampled_at", setting: "DB_RETENTION_SNMP_DAYS" },
  { table: "sessions", time: "expires_at", setting: "DB_RETENTION_SESSION_DAYS" },
] as const;

type Mode = "dry-run" | "apply";
type Env = Record<string, string | undefined>;

function integer(env: Env, name: string, min: number, max: number): number | undefined {
  const raw = env[name]?.trim();
  if (!raw) return undefined;
  const n = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(n) || n < min || n > max)
    throw new Error(`${name} must be an integer from ${min} to ${max}`);
  return n;
}

export function retentionConfig(args: string[], env: Env = process.env) {
  if (args.length > 1 || (args[0] && !["--dry-run", "--apply"].includes(args[0])))
    throw new Error("Usage: db:retention [--dry-run | --apply]");
  const mode: Mode = args[0] === "--apply" ? "apply" : "dry-run";
  const jobs = targets.flatMap((target) => {
    const days = integer(env, target.setting, target.table === "sessions" ? 0 : 1, 36_500);
    return days === undefined ? [] : [{ ...target, days }];
  });
  return {
    mode,
    jobs,
    batchSize: integer(env, "DB_RETENTION_BATCH_SIZE", 1, 5000) ?? 1000,
    maxBatches: integer(env, "DB_RETENTION_MAX_BATCHES", 1, 100) ?? 10,
  };
}

type Config = ReturnType<typeof retentionConfig>;
type Job = Config["jobs"][number];
type Report = {
  table: Job["table"];
  cutoff: string;
  eligible?: string;
  deleted?: number;
  limitReached?: boolean;
};

async function runJob(client: PoolClient, config: Config, job: Job, now: Date): Promise<Report> {
  const { table, time } = job;
  const cutoff = new Date(now.getTime() - job.days * 86_400_000).toISOString();
  if (config.mode === "dry-run") {
    const { rows } = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.${table} WHERE ${time} < $1::timestamptz`,
      [cutoff],
    );
    return { table, cutoff, eligible: rows[0]?.count ?? "0" };
  }

  let deleted = 0;
  for (let batch = 0; batch < config.maxBatches; batch++) {
    const result = await client.query(
      `WITH expired AS (
        SELECT id FROM public.${table} WHERE ${time} < $1::timestamptz
        ORDER BY ${time},id LIMIT $2
      )
      DELETE FROM public.${table} AS records USING expired
      WHERE records.id=expired.id AND records.${time} < $1::timestamptz`,
      [cutoff, config.batchSize],
    );
    const count = result.rowCount ?? 0;
    deleted += count;
    if (count < config.batchSize) break;
  }

  return { table, cutoff, deleted, limitReached: deleted === config.batchSize * config.maxBatches };
}

export async function runRetention(
  pool: Pick<Pool, "connect">,
  config: Config,
  report: (result: Report) => void,
) {
  if (!config.jobs.length) return "disabled";
  const client = await pool.connect();
  try {
    if (config.mode === "apply") {
      const { rows } = await client.query<{ locked: boolean }>(
        "SELECT pg_try_advisory_lock($1, $2) AS locked",
        [20261127, 2],
      );
      if (!rows[0]?.locked) return "already_running";
      await client.query("SET lock_timeout = '2s'");
    }
    const { rows } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
    const now = rows[0]?.now;
    if (!now) throw new Error("PostgreSQL did not return its current time");
    for (const job of config.jobs) report(await runJob(client, config, job, now));
    return "completed";
  } finally {
    client.release(true);
  }
}
