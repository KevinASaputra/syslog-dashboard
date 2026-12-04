import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeLogCursor, type LogRow, logPage, logPageQuery } from "./pagination";

const entries: LogRow[] = Array.from({ length: 3 }, (_, index) => ({
  id: `00000000-0000-0000-0000-00000000000${index + 1}`,
  source_ip: "192.0.2.1",
  hostname: "fixture",
  severity: 4,
  application: null,
  message: "example",
  received_at: `2026-01-01T00:00:00.12345${index}Z`,
}));

test("builds an indexed keyset with full PostgreSQL timestamp precision and literal filter escaping", () => {
  const params = new URLSearchParams({
    older: encodeLogCursor(entries[1]),
    severity: "4",
    source: "a_%",
    pageSize: "2",
    page: "50000",
  });
  const query = logPageQuery(params);
  assert.deepEqual(query.values, [4, "%a\\_\\%%", entries[1].received_at, entries[1].id, 3]);
  assert.match(query.text, /\(l\.received_at,l\.id\) < \(\$3::timestamptz,\$4::uuid\)/);
  assert.doesNotMatch(query.text, /OFFSET|count\(/i);
});

test("rejects invalid cursors and preserves navigation order and bounded page size", () => {
  const impossibleDate = encodeLogCursor({
    ...entries[0],
    received_at: "2026-02-30T00:00:00.000000Z",
  });
  const fallBack = logPageQuery(new URLSearchParams({ older: impossibleDate, pageSize: "999" }));
  assert.deepEqual(fallBack.values, [101]);
  assert.equal(fallBack.hasCursor, false);
  const query = logPageQuery(
    new URLSearchParams({ newer: encodeLogCursor(entries[0]), pageSize: "1" }),
  );
  assert.match(query.text, /ORDER BY l\.received_at ASC,l\.id ASC/);
  assert.deepEqual(logPage(entries.slice(1), query), {
    items: [entries[1]],
    hasCursor: true,
    older: encodeLogCursor(entries[1]),
    newer: encodeLogCursor(entries[1]),
  });
});
