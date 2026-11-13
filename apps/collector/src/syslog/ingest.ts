import { Pool } from "pg";

import type { ParsedSyslog } from "./parser.js";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 5_000,
});

export async function ingestSyslog(
  message: ParsedSyslog,
  sourceIp: string,
  sourcePort: number,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const device = await client.query<{ id: string }>(
      "SELECT id FROM devices WHERE ip_address = $1::inet LIMIT 1",
      [sourceIp],
    );
    await client.query(
      `INSERT INTO logs (source_ip, source_port, transport, device_id, hostname, facility, severity, application, process_id, event_timestamp, message, raw_message)
       VALUES ($1::inet, $2, 'udp', $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        sourceIp,
        sourcePort,
        device.rows[0]?.id ?? null,
        message.hostname,
        message.facility,
        message.severity,
        message.application,
        message.processId,
        message.eventTimestamp,
        message.message,
        message.rawMessage,
      ],
    );
    if (device.rows[0])
      await client.query("UPDATE devices SET last_log_at = NOW() WHERE id = $1", [
        device.rows[0].id,
      ]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function closeIngestion(): Promise<void> {
  await pool.end();
}
