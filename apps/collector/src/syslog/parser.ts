export interface ParsedSyslog {
  eventTimestamp: Date | null;
  hostname: string | null;
  facility: number | null;
  severity: number | null;
  application: string | null;
  processId: string | null;
  message: string;
  rawMessage: string;
}

const RFC3164 =
  /^<([0-9]{1,3})>([A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})\s+(\S+)\s+([^:[\s]+)(?:\[([^\]]+)\])?:\s?(.*)$/;
const RFC5424 = /^<([0-9]{1,3})>1\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(?:-|\[.*?\])\s?(.*)$/;

export function parseSyslog(raw: string, receivedAt: Date): ParsedSyslog {
  const rawMessage = raw.replaceAll("\0", "").slice(0, 65_535);
  const rfc3164 = RFC3164.exec(rawMessage);
  const rfc5424 = RFC5424.exec(rawMessage);
  const match = rfc3164 ?? rfc5424;
  if (!match)
    return {
      eventTimestamp: null,
      hostname: null,
      facility: null,
      severity: null,
      application: null,
      processId: null,
      message: rawMessage,
      rawMessage,
    };

  const priority = Number(match[1]);
  if (!Number.isInteger(priority) || priority > 191)
    return {
      eventTimestamp: null,
      hostname: null,
      facility: null,
      severity: null,
      application: null,
      processId: null,
      message: rawMessage,
      rawMessage,
    };
  if (rfc3164) {
    const date = new Date(`${receivedAt.getUTCFullYear()} ${match[2]} UTC`);
    return {
      eventTimestamp: Number.isNaN(date.getTime()) ? null : date,
      hostname: match[3] ?? null,
      facility: priority >> 3,
      severity: priority & 7,
      application: match[4] ?? null,
      processId: match[5] ?? null,
      message: match[6] ?? "",
      rawMessage,
    };
  }
  return {
    eventTimestamp: match[2] === "-" ? null : new Date(match[2]!),
    hostname: match[3] ?? null,
    facility: priority >> 3,
    severity: priority & 7,
    application: match[4] === "-" ? null : (match[4] ?? null),
    processId: match[5] === "-" ? null : (match[5] ?? null),
    message: match[7] ?? "",
    rawMessage,
  };
}
