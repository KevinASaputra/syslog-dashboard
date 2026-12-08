import {
  calculateCounterRate,
  type DeviceStatus,
  pollRetryDelay,
  transitionStatus,
} from "@syslog/core/polling";
import type { DevicePollResult, PollFailure, SnmpPollError } from "@syslog/snmp/client";
import type { Pool, PoolClient } from "pg";
import type { PollableDevice } from "./leases.js";

interface PreviousDevice {
  status: DeviceStatus;
  last_poll_at: string | null;
  poll_failure_count: number;
  poll_interval_seconds: number;
}

interface PreviousInterfaceSample {
  interface_id: string;
  uptime_ticks: string | null;
  host_uptime_ticks: string | null;
  in_octets: string | null;
  out_octets: string | null;
  in_counter_bits: 32 | 64 | null;
  out_counter_bits: 32 | 64 | null;
  in_counter_observed_at: Date | null;
  out_counter_observed_at: Date | null;
  interface_last_change_ticks: string | null;
  counter_discontinuity_ticks: string | null;
  speed_bps: string | null;
  oper_status: string | null;
}

function parseBigint(value: string | null): bigint | null {
  return value === null ? null : BigInt(value);
}

function freshUntil(observedAt: Date | null, intervalSeconds: number): Date | null {
  return observedAt && new Date(observedAt.getTime() + intervalSeconds * 2_000);
}

async function saveSamples(
  client: PoolClient,
  deviceId: string,
  data: DevicePollResult,
  previous: PreviousDevice,
): Promise<void> {
  const disks = data.disks.map(({ index, name, totalBytes, usedBytes }) => ({
    index,
    name,
    totalBytes: totalBytes.toString(),
    usedBytes: usedBytes.toString(),
  }));
  await client.query(
    `INSERT INTO poll_samples (
      device_id, sampled_at, uptime_ticks, host_uptime_ticks, cpu_percent,
      memory_total_bytes, memory_used_bytes, disks, partial
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      deviceId,
      data.sampledAt,
      data.uptimeTicks,
      data.hostUptimeTicks,
      data.cpuPercent,
      data.memory?.totalBytes ?? null,
      data.memory?.usedBytes ?? null,
      JSON.stringify(disks),
      data.metricStatus !== "available",
    ],
  );

  if (data.inventoryIndexes !== null) {
    await client.query(
      `UPDATE interfaces SET stale_at=$2
      WHERE device_id=$1 AND stale_at IS NULL AND NOT (if_index=ANY($3::bigint[]))`,
      [deviceId, data.sampledAt, data.inventoryIndexes],
    );
  }
  if (!data.interfaces.length) return;
  const previousSamples = new Map<string, PreviousInterfaceSample>();
  if (previous.last_poll_at) {
    const result = await client.query<PreviousInterfaceSample>(
      `SELECT s.interface_id, s.uptime_ticks, s.host_uptime_ticks, s.in_octets, s.out_octets,
        s.in_counter_bits, s.out_counter_bits, s.in_counter_observed_at, s.out_counter_observed_at,
        s.interface_last_change_ticks, s.counter_discontinuity_ticks, s.speed_bps, s.oper_status
      FROM poll_samples s JOIN interfaces i ON i.id=s.interface_id
      WHERE s.device_id=$1 AND s.sampled_at=$2 AND i.stale_at IS NULL`,
      [deviceId, previous.last_poll_at],
    );
    for (const row of result.rows) previousSamples.set(row.interface_id, row);
  }
  const inventory = data.interfaces.map((iface) => ({
    if_index: iface.index,
    name: iface.name && Array.from(iface.name).slice(0, 255).join(""),
    description: iface.description && Array.from(iface.description).slice(0, 500).join(""),
    admin_up: iface.adminStatus === null ? null : iface.adminStatus === 1,
    oper_up: iface.operStatus === null ? null : iface.operStatus === 1,
    in_fresh_until: freshUntil(iface.inObservedAt, previous.poll_interval_seconds),
    out_fresh_until: freshUntil(iface.outObservedAt, previous.poll_interval_seconds),
  }));
  const { rows: saved } = await client.query<{ id: string; if_index: string }>(
    `INSERT INTO interfaces(device_id, if_index, name, description, admin_up, oper_up,
        updated_at, last_seen_at, fresh_until, in_counter_fresh_until, out_counter_fresh_until)
      SELECT $1, if_index, name, description, admin_up, oper_up, $2, $2, $4, in_fresh_until, out_fresh_until
      FROM jsonb_to_recordset($3::jsonb) AS i(
        if_index bigint, name text, description text, admin_up boolean, oper_up boolean,
        in_fresh_until timestamptz, out_fresh_until timestamptz
      )
      ON CONFLICT (device_id, if_index) DO UPDATE SET
        name=COALESCE(EXCLUDED.name, interfaces.name),
        description=COALESCE(EXCLUDED.description, interfaces.description),
        admin_up=COALESCE(EXCLUDED.admin_up, interfaces.admin_up),
        oper_up=COALESCE(EXCLUDED.oper_up, interfaces.oper_up),
        last_seen_at=EXCLUDED.last_seen_at,
        fresh_until=EXCLUDED.fresh_until,
        stale_at=NULL,
        in_counter_fresh_until=CASE WHEN interfaces.stale_at IS NOT NULL THEN EXCLUDED.in_counter_fresh_until
          ELSE COALESCE(EXCLUDED.in_counter_fresh_until, interfaces.in_counter_fresh_until) END,
        out_counter_fresh_until=CASE WHEN interfaces.stale_at IS NOT NULL THEN EXCLUDED.out_counter_fresh_until
          ELSE COALESCE(EXCLUDED.out_counter_fresh_until, interfaces.out_counter_fresh_until) END,
        updated_at=EXCLUDED.updated_at
      RETURNING id, if_index`,
    [
      deviceId,
      data.sampledAt,
      JSON.stringify(inventory),
      freshUntil(data.sampledAt, previous.poll_interval_seconds),
    ],
  );
  const interfaceIds = new Map(saved.map((row) => [Number(row.if_index), row.id]));
  const samples = data.interfaces.map((iface) => {
    const id = interfaceIds.get(iface.index);
    if (!id) throw new Error(`Missing persisted interface ${iface.index}`);
    const older = previousSamples.get(id);
    const rate = (
      direction: "in" | "out",
      octets: bigint | null,
      bits: 32 | 64 | null,
      observedAt: Date | null,
    ) => {
      const previousAt = older?.[`${direction}_counter_observed_at`];
      if (!older || !previousAt || !observedAt) return null;
      return calculateCounterRate(
        {
          octets: parseBigint(older[`${direction}_octets`]),
          bits: older[`${direction}_counter_bits`],
          uptimeTicks: parseBigint(older.uptime_ticks),
          hostUptimeTicks: parseBigint(older.host_uptime_ticks),
          discontinuityTicks: parseBigint(older.counter_discontinuity_ticks),
          speedBps: older.speed_bps === null ? null : Number(older.speed_bps),
          lastChangeTicks: parseBigint(older.interface_last_change_ticks),
          operStatus: older.oper_status === null ? null : Number(older.oper_status),
        },
        {
          octets,
          bits,
          uptimeTicks: data.uptimeTicks,
          hostUptimeTicks: data.hostUptimeTicks,
          discontinuityTicks: iface.discontinuityTicks,
          speedBps: iface.speedBps,
          lastChangeTicks: iface.lastChangeTicks,
          operStatus: iface.operStatus,
        },
        observedAt.getTime() - previousAt.getTime(),
      );
    };
    return {
      interface_id: id,
      in_octets: iface.inOctets?.toString() ?? null,
      out_octets: iface.outOctets?.toString() ?? null,
      in_counter_bits: iface.inCounterBits,
      out_counter_bits: iface.outCounterBits,
      in_counter_observed_at: iface.inObservedAt,
      out_counter_observed_at: iface.outObservedAt,
      interface_last_change_ticks: iface.lastChangeTicks?.toString() ?? null,
      counter_discontinuity_ticks: iface.discontinuityTicks?.toString() ?? null,
      speed_bps: iface.speedBps,
      in_bytes_per_second: rate("in", iface.inOctets, iface.inCounterBits, iface.inObservedAt),
      out_bytes_per_second: rate("out", iface.outOctets, iface.outCounterBits, iface.outObservedAt),
      partial: data.metricStatus !== "available",
      oper_status: iface.operStatus?.toString() ?? null,
    };
  });
  await client.query(
    `INSERT INTO poll_samples (
      device_id, sampled_at, uptime_ticks, host_uptime_ticks, interface_id, in_octets, out_octets,
      in_counter_bits, out_counter_bits, counter_discontinuity_ticks, speed_bps,
      in_bytes_per_second, out_bytes_per_second, oper_status, in_counter_observed_at,
      out_counter_observed_at, interface_last_change_ticks, partial
    ) SELECT $1,$2,$3,$4, interface_id, in_octets, out_octets,
      in_counter_bits, out_counter_bits, counter_discontinuity_ticks, speed_bps,
      in_bytes_per_second, out_bytes_per_second, oper_status, in_counter_observed_at,
      out_counter_observed_at, interface_last_change_ticks, partial
    FROM jsonb_to_recordset($5::jsonb) AS s(
      interface_id uuid, in_octets numeric, out_octets numeric, in_counter_bits smallint,
      out_counter_bits smallint, counter_discontinuity_ticks numeric, speed_bps numeric,
      in_bytes_per_second double precision, out_bytes_per_second double precision, oper_status text,
      in_counter_observed_at timestamptz, out_counter_observed_at timestamptz,
      interface_last_change_ticks numeric, partial boolean
    )`,
    [deviceId, data.sampledAt, data.uptimeTicks, data.hostUptimeTicks, JSON.stringify(samples)],
  );
}

export type PollOutcome = { data: DevicePollResult } | { error: SnmpPollError };

function failureCode(outcome: PollOutcome): PollFailure | null {
  if ("error" in outcome) return outcome.error.code;
  const { warnings } = outcome.data;
  return (
    warnings.find(({ code }) => code === "authentication" || code === "poll_timeout")?.code ??
    warnings[0]?.code ??
    null
  );
}

export async function savePoll(
  pool: Pool,
  device: PollableDevice,
  outcome: PollOutcome,
  retry: { baseMs: number; maxMs: number },
): Promise<boolean> {
  const client = await pool.connect();
  let discardClient = false;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<PreviousDevice>(
      `SELECT status, last_poll_at::text, poll_interval_seconds, poll_failure_count
      FROM devices WHERE id=$1 AND snmp_enabled AND poll_lease_token=$2
        AND poll_lease_expires_at > clock_timestamp()
        AND updated_at=$3::timestamptz
      FOR UPDATE`,
      [device.id, device.poll_lease_token, device.settings_revision],
    );
    const previous = rows[0];
    if (!previous) {
      await client.query("ROLLBACK");
      return false;
    }

    const data = "data" in outcome ? outcome.data : null;
    const transport = "error" in outcome ? outcome.error.transportStatus : "reachable";
    const authentication =
      "error" in outcome ? outcome.error.authenticationStatus : outcome.data.authenticationStatus;
    const metricStatus = data?.metricStatus ?? "unavailable";
    const status = data ? "up" : transport === "unknown" ? previous.status : "down";
    const sampledAt = data?.sampledAt ?? new Date();
    const failure = failureCode(outcome);
    const failures = failure ? Math.min(previous.poll_failure_count + 1, 31) : 0;
    const delay = failure
      ? pollRetryDelay(failures, retry.baseMs, retry.maxMs)
      : previous.poll_interval_seconds * 1_000;
    const metricFreshness = Object.fromEntries(
      Object.entries(data?.metricObservedAt ?? {}).map(([group, observedAt]) => [
        group,
        freshUntil(observedAt, previous.poll_interval_seconds),
      ]),
    );
    if (data) await saveSamples(client, device.id, data, previous);
    if (transitionStatus(previous.status, status)) {
      await client.query(
        `INSERT INTO device_events(device_id, previous_status, current_status, occurred_at)
        VALUES($1,$2,$3,$4)`,
        [device.id, previous.status, status, sampledAt],
      );
    }
    await client.query(
      `UPDATE devices SET status=$2, last_poll_at=$3,
        hostname=COALESCE(left($4, 255), hostname), sys_description=COALESCE($5, sys_description),
        snmp_transport_status=$6, snmp_authentication_status=$7, snmp_metric_status=$8,
        snmp_metric_fresh_until=snmp_metric_fresh_until || $9::jsonb,
        poll_failure_code=$10, poll_failure_count=$11,
        next_poll_at=clock_timestamp() + $12::double precision * interval '1 millisecond',
        poll_lease_token=NULL, poll_lease_expires_at=NULL
      WHERE id=$1`,
      [
        device.id,
        status,
        sampledAt,
        data?.sysName ?? null,
        data?.sysDescr ?? null,
        transport,
        authentication,
        metricStatus,
        JSON.stringify(metricFreshness),
        failure,
        failures,
        delay,
      ],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discardClient = true;
    }
    throw error;
  } finally {
    client.release(discardClient);
  }
}
