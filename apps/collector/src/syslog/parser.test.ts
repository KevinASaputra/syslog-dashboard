import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSyslog } from "./parser.js";

const receipt = new Date("2026-11-09T00:00:00Z");

test("RFC 3164 parses priority, tag, PID and payload without trimming raw data", () => {
  const raw = "<13>Oct 11 22:14:15 edge-router sshd[42]: login \r\n";
  const message = parseSyslog(raw, receipt);
  assert.equal(message.facility, 1);
  assert.equal(message.severity, 5);
  assert.equal(message.hostname, "edge-router");
  assert.equal(message.application, "sshd");
  assert.equal(message.processId, "42");
  assert.equal(message.eventTimestamp?.toISOString(), "2026-10-11T22:14:15.000Z");
  assert.equal(message.message, "login \r\n");
  assert.equal(message.rawMessage, raw);
});

test("RFC 3164 infers the nearest year and applies the configured UTC offset", () => {
  const message = parseSyslog(
    "<13>Dec 31 23:59:59 fw link down",
    new Date("2026-12-31T17:00:03Z"),
    420,
  );
  assert.equal(message.eventTimestamp?.toISOString(), "2026-12-31T16:59:59.000Z");
  assert.equal(message.application, null);
  assert.equal(message.message, "link down");
  assert.equal(
    parseSyslog(
      "<13>Jan  1 00:00:02 fw test",
      new Date("2026-12-31T23:59:58Z"),
    ).eventTimestamp?.getUTCFullYear(),
    2027,
  );
  assert.equal(parseSyslog("<13>Feb 30 24:01:00 fw invalid", receipt).eventTimestamp, null);
});

test("RFC 5424 preserves MSGID and ordered structured data with escaped values and repeated params", () => {
  const data = '[meta@32473 k="a\\]b\\"c\\\\d" k="\\q"][origin ip="192.0.2.3"][empty]';
  const raw = `<165>1 2024-02-29T23:01:10.123456+07:00 fw agent 829 ID47 ${data} \uFEFFbody\nnext `;
  const message = parseSyslog(raw, receipt);
  assert.equal(message.facility, 20);
  assert.equal(message.severity, 5);
  assert.equal(message.messageId, "ID47");
  assert.equal(message.eventTimestamp?.toISOString(), "2024-02-29T16:01:10.123Z");
  assert.deepEqual(message.structuredData, [
    {
      id: "meta@32473",
      params: [
        { name: "k", value: 'a]b"c\\d' },
        { name: "k", value: "\\q" },
      ],
    },
    { id: "origin", params: [{ name: "ip", value: "192.0.2.3" }] },
    { id: "empty", params: [] },
  ]);
  assert.equal(message.message, "body\nnext ");
  assert.equal(message.rawMessage, raw);
});

test("RFC 5424 NILVALUE and malformed values remain storable", () => {
  assert.deepEqual(parseSyslog("<34>1 - - - - - -", receipt), {
    eventTimestamp: null,
    hostname: null,
    facility: 4,
    severity: 2,
    application: null,
    processId: null,
    messageId: null,
    structuredData: null,
    message: "",
    rawMessage: "<34>1 - - - - - -",
  });
  for (const timestamp of [
    "2026-02-29T00:00:00Z",
    "2026-01-01T24:00:00Z",
    "2026-01-01T10:00:60Z",
    "2026-01-01T09:00:00+01:99",
    "0001-01-01T00:00:00+01:00",
    "9999-12-31T23:59:59-01:00",
    "2026-01-01T00:00:00Z\n",
    "oops",
  ]) {
    const result = parseSyslog(`<34>1 ${timestamp} h app - KEEP [x a="unterminated`, receipt);
    assert.equal(result.eventTimestamp, null);
    assert.equal(result.messageId, "KEEP");
    assert.equal(result.structuredData, null);
    assert.equal(result.message, '[x a="unterminated');
  }
  assert.equal(parseSyslog("<192>bad\0data", receipt).message, "<192>baddata");
  assert.equal(parseSyslog("<192>bad", receipt).facility, null);
  assert.equal(parseSyslog("<13>broken", receipt).severity, 5);
});
