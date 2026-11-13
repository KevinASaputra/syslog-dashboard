import { describe, expect, test } from "bun:test";

import { parseSyslog } from "./parser.js";

describe("parseSyslog", () => {
  test("parses priority and message while preserving raw RFC3164 payload", () => {
    const parsed = parseSyslog("<13>Oct 11 22:14:15 edge-router sshd[42]: login", new Date("2026-11-09T00:00:00Z"));
    expect(parsed.facility).toBe(1);
    expect(parsed.severity).toBe(5);
    expect(parsed.hostname).toBe("edge-router");
    expect(parsed.application).toBe("sshd");
    expect(parsed.message).toBe("login");
    expect(parsed.rawMessage).toContain("<13>");
  });

  test("keeps malformed and unmatched-format payloads without throwing", () => {
    expect(parseSyslog("device says broken", new Date()).rawMessage).toBe("device says broken");
  });
});
