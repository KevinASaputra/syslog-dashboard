export interface StructuredDataElement {
  id: string;
  params: { name: string; value: string }[];
}

export interface ParsedSyslog {
  eventTimestamp: Date | null;
  hostname: string | null;
  facility: number | null;
  severity: number | null;
  application: string | null;
  processId: string | null;
  messageId: string | null;
  structuredData: StructuredDataElement[] | null;
  message: string;
  rawMessage: string;
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const legacyHeader = /^([A-Za-z]{3}) +(\d{1,2}) +(\d{2}):(\d{2}):(\d{2}) +(\S+)(?: +|$)/;
const modernHeader = /^1 ([^ ]+) ([^ ]+) ([^ ]+) ([^ ]+) ([^ ]+) /;
const timestamp5424 =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|([+-])(\d{2}):(\d{2}))$/;
const legacyTag = /^([^:[\]\s]+)(?:\[([^\]\s]+)\])?: ?/;
const nonPrintableAscii = /[^!-~]/;
// SD-NAME permits printable ASCII except double quote, equals and closing bracket.
const sdName = /[!#-\x3c\x3e-\x5c\x5e-\x7e]/;

function calendarDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): number | null {
  if (
    year < 1 ||
    year > 9999 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  )
    return null;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second);
  return date.getUTCMonth() === month - 1 ? date.getTime() : null;
}

function parseModernTimestamp(value: string): Date | null {
  const match = timestamp5424.exec(value);
  if (!match || match[0] !== value) return null;
  const [
    ,
    year,
    month,
    day,
    hour,
    minute,
    second,
    fraction = "",
    zone,
    sign,
    offsetHour,
    offsetMinute,
  ] = match;
  const epoch = calendarDate(
    Number(year),
    Number(month),
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
  if (epoch === null || Number(offsetHour) > 23 || Number(offsetMinute) > 59) return null;
  const offset =
    zone === "Z" ? 0 : (Number(offsetHour) * 60 + Number(offsetMinute)) * (sign === "-" ? -1 : 1);
  const date = new Date(epoch + Number(fraction.padEnd(3, "0").slice(0, 3)) - offset * 60_000);
  const utcYear = date.getUTCFullYear();
  return utcYear >= 1 && utcYear <= 9999 ? date : null;
}

function parseLegacyTimestamp(
  match: RegExpExecArray,
  receivedAt: Date,
  offset: number,
): Date | null {
  const localReceipt = receivedAt.getTime() + offset * 60_000;
  if (!Number.isFinite(localReceipt)) return null;
  const year = new Date(localReceipt).getUTCFullYear();
  const month = months.indexOf(match[1]) + 1;
  const [day, hour, minute, second] = match.slice(2, 6).map(Number);
  const current = calendarDate(year, month, day, hour, minute, second);
  if (current === null) return null;
  let nearest = current;
  for (const alternate of [year - 1, year + 1]) {
    const candidate = calendarDate(alternate, month, day, hour, minute, second);
    if (candidate !== null && Math.abs(candidate - localReceipt) < Math.abs(nearest - localReceipt))
      nearest = candidate;
  }
  return new Date(nearest - offset * 60_000);
}

function token(value: string, limit: number): string | null {
  return value && value !== "-" && value.length <= limit && !nonPrintableAscii.test(value)
    ? value
    : null;
}

function readStructuredData(
  body: string,
): { elements: StructuredDataElement[] | null; end: number } | null {
  if (body === "-" || body.startsWith("- ")) return { elements: null, end: 1 };
  if (body[0] !== "[") return null;
  const elements: StructuredDataElement[] = [];
  let cursor = 0;

  function readName(): string | null {
    const start = cursor;
    while (cursor < body.length && sdName.test(body[cursor])) cursor++;
    const length = cursor - start;
    return length > 0 && length <= 32 ? body.slice(start, cursor) : null;
  }

  while (body[cursor] === "[") {
    cursor++;
    const id = readName();
    if (!id) return null;
    const params: StructuredDataElement["params"] = [];
    while (body[cursor] === " ") {
      cursor++;
      const name = readName();
      if (!name || body.slice(cursor, cursor + 2) !== '="') return null;
      cursor += 2;
      let value = "";
      while (cursor < body.length && body[cursor] !== '"') {
        const char = body[cursor++];
        if (char === "]") return null;
        const next = body[cursor];
        if (char === "\\" && (next === "\\" || next === '"' || next === "]")) {
          value += next;
          cursor++;
        } else {
          value += char;
        }
      }
      if (body[cursor++] !== '"') return null;
      params.push({ name, value });
    }
    if (body[cursor++] !== "]") return null;
    elements.push({ id, params });
  }
  return cursor === body.length || body[cursor] === " " ? { elements, end: cursor } : null;
}

export function parseSyslog(raw: string, receivedAt: Date, legacyOffsetMinutes = 0): ParsedSyslog {
  const rawMessage = raw.replaceAll("\0", "");
  const pri = /^<(\d{1,3})>/.exec(rawMessage);
  const priority = pri ? Number(pri[1]) : -1;
  const validPriority = priority >= 0 && priority <= 191;
  const result: ParsedSyslog = {
    eventTimestamp: null,
    hostname: null,
    facility: validPriority ? priority >> 3 : null,
    severity: validPriority ? priority & 7 : null,
    application: null,
    processId: null,
    messageId: null,
    structuredData: null,
    message: rawMessage,
    rawMessage,
  };
  const body = validPriority && pri ? rawMessage.slice(pri[0].length) : rawMessage;
  const modern = validPriority && modernHeader.exec(body);
  if (modern) {
    const [, timestamp, hostname, application, processId, messageId] = modern;
    const payload = body.slice(modern[0].length);
    const structured = readStructuredData(payload);
    return {
      ...result,
      eventTimestamp: parseModernTimestamp(timestamp),
      hostname: token(hostname, 255),
      application: token(application, 48),
      processId: token(processId, 128),
      messageId: token(messageId, 32),
      structuredData: structured?.elements ?? null,
      message: (structured ? payload.slice(structured.end + 1) : payload).replace(/^\uFEFF/, ""),
    };
  }
  const legacy = legacyHeader.exec(body);
  if (!legacy) return result;
  const payload = body.slice(legacy[0].length);
  const tag = legacyTag.exec(payload);
  return {
    ...result,
    eventTimestamp: parseLegacyTimestamp(legacy, receivedAt, legacyOffsetMinutes),
    hostname: token(legacy[6], 255),
    application: tag ? token(tag[1], 255) : null,
    processId: tag?.[2] ? token(tag[2], 128) : null,
    message: tag ? payload.slice(tag[0].length) : payload,
  };
}
