import { describe, expect, test } from "bun:test";
import { redactDevice } from "./redaction";

describe("redactDevice", () => {
  test("never returns SNMP secrets to callers", () => {
    const safe = redactDevice({
      id: "1",
      snmpAuthSecretEncrypted: "cipher",
      snmpPrivacySecretEncrypted: "cipher2",
      snmpCommunityEncrypted: "cipher3",
      name: "router",
    });
    expect(safe).toEqual({ id: "1", name: "router" });
  });
});
