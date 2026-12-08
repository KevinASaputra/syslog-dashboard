import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { type DeviceSettings, parseDeviceSettings } from "./settings";

const current: DeviceSettings = {
  name: "Fixture",
  ip_address: "192.0.2.10",
  hostname: null,
  device_type: "switch",
  snmp_enabled: true,
  snmp_host: "fixture.example.test",
  snmp_port: 161,
  snmp_version: "v2c",
  poll_interval_seconds: 60,
  snmp_username: null,
  snmp_security_level: null,
  snmp_auth_protocol: null,
  snmp_privacy_protocol: null,
  has_community: true,
  has_auth_secret: false,
  has_privacy_secret: false,
  revision: "fixture-revision",
};

function form(fields: Record<string, string> = {}): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    name: "Fixture",
    ipAddress: "192.0.2.10",
    snmpEnabled: "on",
    ...fields,
  }))
    data.set(key, value);
  return data;
}

test("uses the v2c default and accepts a new read-only community without v3 fields", () => {
  const community = randomUUID();
  expect(parseDeviceSettings(form())).toBe("community");
  expect(parseDeviceSettings(form({ community }))).toBe("community-access");
  expect(
    parseDeviceSettings(
      form({ community, readOnlyCommunity: "on", snmpHost: "fixture.example.test" }),
    ),
  ).toMatchObject({ version: "v2c", username: null, host: "fixture.example.test" });
});

test("blank v2c edit leaves the community unchanged but cannot reuse a v3 credential", () => {
  expect(
    parseDeviceSettings(form({ snmpPort: "1161", pollIntervalSeconds: "30" }), current),
  ).toMatchObject({ version: "v2c", community: "", port: 1161, interval: 30 });
  expect(
    parseDeviceSettings(form({ snmpVersion: "v2c" }), { ...current, snmp_version: "v3" }),
  ).toBe("community");
});

test("blank v3 edit keeps stored secrets and requires privacy for authPriv", () => {
  const v3: DeviceSettings = {
    ...current,
    snmp_version: "v3",
    snmp_username: "fixture-user",
    snmp_security_level: "authPriv",
    snmp_auth_protocol: "sha256",
    snmp_privacy_protocol: "aes",
    has_community: false,
    has_auth_secret: true,
    has_privacy_secret: true,
  };
  const data = form({ snmpVersion: "v3", snmpUsername: "fixture-user", securityLevel: "authPriv" });
  expect(parseDeviceSettings(data, v3)).toMatchObject({
    version: "v3",
    authSecret: "",
    privacySecret: "",
  });
  expect(parseDeviceSettings(data, { ...v3, has_privacy_secret: false })).toBe("snmp-credentials");
  expect(parseDeviceSettings(data, current)).toBe("snmp-credentials");
});
