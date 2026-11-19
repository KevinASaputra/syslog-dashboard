import { calculateCounterRate, type DeviceStatus, transitionStatus } from "@syslog/core/polling";
import type { DevicePollResult } from "@syslog/snmp/client";
import type { Pool, PoolClient } from "pg";

interface PreviousInterfaceSample {
  interface_id: string;
  uptime_ticks: string | null;
  host_uptime_ticks: string | null;
  in_octets: string | null;
  out_octets: string | null;
  in_counter_bits: 32 | 64 | null;
  out_counter_bits: 32 | 64 | null;
  counter_discontinuity_ticks: string | null;
  speed_bps: string | null;
}

function parseBigint(value: string | null): bigint | null {
  return value === null ? null : BigInt(value);
}

async function saveSamples(
  client: PoolClient,
  deviceId: string,
  data: DevicePollResult,
  previous: { status: DeviceStatus; last_poll_at: string | null },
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
      data.warnings.length > 0,
    ],
  );

  if (!data.interfaces.length) return;
  const previousSamples = new Map<string, PreviousInterfaceSample>();
  const previousAt = previous.last_poll_at;
  if (previous.status === "up" && previousAt) {
    const result = await client.query<PreviousInterfaceSample>(
      `SELECT interface_id, uptime_ticks, host_uptime_ticks, in_octets, out_octets,
        in_counter_bits, out_counter_bits, counter_discontinuity_ticks, speed_bps
      FROM poll_samples WHERE device_id=$1 AND sampled_at=$2 AND interface_id IS NOT NULL`,
      [deviceId, previousAt],
    );
    for (const row of result.rows) previousSamples.set(row.interface_id, row);
  }
  const elapsedMs = previousAt ? data.sampledAt.getTime() - new Date(previousAt).getTime() : 0;

  const inventory = data.interfaces.map((iface) => ({
    if_index: iface.index,
    name: iface.name && Array.from(iface.name).slice(0, 255).join(""),
    description: iface.description && Array.from(iface.description).slice(0, 500).join(""),
    admin_up: iface.adminStatus === null ? null : iface.adminStatus === 1,
    oper_up: iface.operStatus === null ? null : iface.operStatus === 1,
  }));
  const { rows: saved } = await client.query<{ id: string; if_index: string }>(
    `INSERT INTO interfaces(device_id, if_index, name, description, admin_up, oper_up, updated_at)
      SELECT $1, if_index, name, description, admin_up, oper_up, $2
      FROM jsonb_to_recordset($3::jsonb) AS i(
        if_index bigint, name text, description text, admin_up boolean, oper_up boolean
      )
      ON CONFLICT (device_id, if_index) DO UPDATE SET
        name=COALESCE(EXCLUDED.name, interfaces.name),
        description=COALESCE(EXCLUDED.description, interfaces.description),
        admin_up=EXCLUDED.admin_up,
        oper_up=EXCLUDED.oper_up,
        updated_at=EXCLUDED.updated_at
      RETURNING id, if_index`,
    [deviceId, data.sampledAt, JSON.stringify(inventory)],
  );
  const interfaceIds = new Map(saved.map((row) => [Number(row.if_index), row.id]));
  const samples = data.interfaces.map((iface) => {
    const id = interfaceIds.get(iface.index);
    if (!id) throw new Error(`Missing persisted interface ${iface.index}`);
    const older = previousSamples.get(id);
    const rate = (direction: "in" | "out", octets: bigint | null, bits: 32 | 64 | null) => {
      if (!older) return null;
      return calculateCounterRate(
        {
          octets: parseBigint(older[`${direction}_octets`]),
          bits: older[`${direction}_counter_bits`],
          uptimeTicks: parseBigint(older.uptime_ticks),
          hostUptimeTicks: parseBigint(older.host_uptime_ticks),
          discontinuityTicks: parseBigint(older.counter_discontinuity_ticks),
          speedBps: older.speed_bps === null ? null : Number(older.speed_bps),
        },
        {
          octets,
          bits,
          uptimeTicks: data.uptimeTicks,
          hostUptimeTicks: data.hostUptimeTicks,
          discontinuityTicks: iface.discontinuityTicks,
          speedBps: iface.speedBps,
        },
        elapsedMs,
      );
    };
    return {
      interface_id: id,
      in_octets: iface.inOctets?.toString() ?? null,
      out_octets: iface.outOctets?.toString() ?? null,
      in_counter_bits: iface.inCounterBits,
      out_counter_bits: iface.outCounterBits,
      counter_discontinuity_ticks: iface.discontinuityTicks?.toString() ?? null,
      speed_bps: iface.speedBps,
      in_bytes_per_second: rate("in", iface.inOctets, iface.inCounterBits),
      out_bytes_per_second: rate("out", iface.outOctets, iface.outCounterBits),
      oper_status: iface.operStatus?.toString() ?? null,
    };
  });
  await client.query(
    `INSERT INTO poll_samples (
      device_id, sampled_at, uptime_ticks, host_uptime_ticks, interface_id, in_octets, out_octets,
      in_counter_bits, out_counter_bits, counter_discontinuity_ticks, speed_bps,
      in_bytes_per_second, out_bytes_per_second, oper_status
    ) SELECT $1,$2,$3,$4, interface_id, in_octets, out_octets,
      in_counter_bits, out_counter_bits, counter_discontinuity_ticks, speed_bps,
      in_bytes_per_second, out_bytes_per_second, oper_status
    FROM jsonb_to_recordset($5::jsonb) AS s(
      interface_id uuid, in_octets numeric, out_octets numeric, in_counter_bits smallint,
      out_counter_bits smallint, counter_discontinuity_ticks numeric, speed_bps numeric,
      in_bytes_per_second double precision, out_bytes_per_second double precision, oper_status text
    )`,
    [deviceId, data.sampledAt, data.uptimeTicks, data.hostUptimeTicks, JSON.stringify(samples)],
  );
}

export async function savePoll(
  pool: Pool,
  deviceId: string,
  expectedLastPoll: string | null,
  data: DevicePollResult | null,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ status: DeviceStatus; last_poll_at: string | null }>(
      `SELECT status, last_poll_at::text FROM devices
      WHERE id=$1 AND snmp_enabled AND last_poll_at IS NOT DISTINCT FROM $2
      FOR UPDATE`,
      [deviceId, expectedLastPoll],
    );
    const previous = rows[0];
    if (previous) {
      const status = data ? "up" : "down";
      const sampledAt = data?.sampledAt ?? new Date();
      await client.query(
        `UPDATE devices SET status=$2, last_poll_at=$3,
          hostname=COALESCE(left($4, 255), hostname),
          sys_description=COALESCE($5, sys_description)
        WHERE id=$1`,
        [deviceId, status, sampledAt, data?.sysName ?? null, data?.sysDescr ?? null],
      );
      if (transitionStatus(previous.status, status))
        await client.query(
          `INSERT INTO device_events(device_id, previous_status, current_status, occurred_at)
          VALUES($1,$2,$3,$4)`,
          [deviceId, previous.status, status, sampledAt],
        );
      if (data) await saveSamples(client, deviceId, data, previous);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
