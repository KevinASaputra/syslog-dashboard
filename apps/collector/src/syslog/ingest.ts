import { randomUUID } from "node:crypto";
import { type ParsedSyslog, parseSyslog } from "./parser.js";

export interface Datagram {
  payload: Buffer;
  receivedAt: Date;
  sourceIp: string;
  sourcePort: number;
}

type LogRow = ParsedSyslog & {
  id: string;
  receivedAt: Date;
  sourceIp: string;
  sourcePort: number;
};

interface BatchDatabase {
  query(text: string, values: [string]): PromiseLike<unknown>;
}

export function prepareBatch(batch: Datagram[], legacyOffsetMinutes: number): LogRow[] {
  return batch.map(({ payload, receivedAt, sourceIp, sourcePort }) => ({
    ...parseSyslog(payload.toString("utf8"), receivedAt, legacyOffsetMinutes),
    id: randomUUID(),
    receivedAt,
    sourceIp,
    sourcePort,
  }));
}

export async function storeBatch(pool: BatchDatabase, rows: LogRow[]): Promise<void> {
  await pool.query(
    `WITH incoming AS (
      SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(
        id uuid, "receivedAt" timestamptz, "eventTimestamp" timestamptz,
        "sourceIp" inet, "sourcePort" integer, hostname text, facility smallint,
        severity smallint, application text, "processId" text, "messageId" text,
        message text, "rawMessage" text, "structuredData" jsonb
      )
    ), inserted AS (
      INSERT INTO logs (id, received_at, event_timestamp, source_ip, source_port, transport,
        device_id, hostname, facility, severity, application, process_id, message_id,
        message, raw_message, structured_data)
      SELECT r.id, r."receivedAt", r."eventTimestamp", r."sourceIp", r."sourcePort", 'udp',
        d.id, r.hostname, r.facility, r.severity, r.application, left(r."processId", 100),
        r."messageId", r.message, r."rawMessage", r."structuredData"
      FROM incoming r LEFT JOIN devices d ON d.ip_address = r."sourceIp"
      ON CONFLICT (id) DO NOTHING
      RETURNING device_id, received_at
    ), last_seen AS (
      SELECT device_id, max(received_at) AS received_at FROM inserted
      WHERE device_id IS NOT NULL GROUP BY device_id
    ), locked AS MATERIALIZED (
      SELECT d.id, seen.received_at FROM last_seen seen JOIN devices d ON d.id = seen.device_id
      WHERE d.last_log_at IS NULL OR d.last_log_at < seen.received_at
      ORDER BY d.id FOR NO KEY UPDATE OF d
    )
    UPDATE devices d SET last_log_at = greatest(d.last_log_at, locked.received_at)
    FROM locked WHERE d.id = locked.id`,
    [JSON.stringify(rows)],
  );
}
