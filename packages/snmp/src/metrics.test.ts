import assert from "node:assert/strict";
import { test } from "node:test";
import { ObjectType, type Varbind } from "net-snmp";
import {
  ciscoMemory,
  cpuPercent,
  hostOids,
  interfaceMetrics,
  interfaceOids,
  legacyInterfaceOids,
  storageMetrics,
} from "./metrics.ts";
import { textValue, unsignedValue } from "./varbinds.ts";

test("decodes unsigned Counter64 BER and validates SNMP exceptions", () => {
  const counter = (hex: string): Varbind => ({
    oid: interfaceOids.in64,
    type: ObjectType.Counter64,
    value: Buffer.from(hex, "hex"),
  });
  assert.equal(unsignedValue(counter("0100000000"), ObjectType.Counter64), 4_294_967_296n);
  assert.equal(
    unsignedValue(counter("00ffffffffffffffff"), ObjectType.Counter64),
    18_446_744_073_709_551_615n,
  );
  assert.equal(unsignedValue(counter("010000000000000000"), ObjectType.Counter64), null);
  assert.equal(
    unsignedValue({ ...counter("01"), type: ObjectType.NoSuchInstance }, ObjectType.Counter64),
    null,
  );
  assert.equal(
    textValue({ oid: "0", type: ObjectType.OctetString, value: Buffer.from(" ethé\0 ") }),
    "ethé",
  );
});

test("discovers interfaces without ifName and falls back separately for each counter", () => {
  const values: Varbind[] = [
    {
      oid: `${interfaceOids.description}.7`,
      type: ObjectType.OctetString,
      value: Buffer.from("eth0"),
    },
    {
      oid: `${interfaceOids.in64}.7`,
      type: ObjectType.Counter64,
      value: Buffer.from("0100000000", "hex"),
    },
    { oid: `${interfaceOids.out64}.7`, type: ObjectType.NoSuchObject },
    { oid: `${legacyInterfaceOids.out32}.7`, type: ObjectType.Counter, value: 100 },
    { oid: `${interfaceOids.operStatus}.8`, type: ObjectType.Integer, value: 5 },
  ];
  const [first, second] = interfaceMetrics(new Map(values.map((value) => [value.oid, value])));
  assert.equal(first?.name, "eth0");
  assert.equal(first?.inCounterBits, 64);
  assert.equal(first?.inOctets, 4_294_967_296n);
  assert.equal(first?.outCounterBits, 32);
  assert.equal(first?.outOctets, 100n);
  assert.equal(first?.adminStatus, null);
  assert.equal(second?.index, 8);
  assert.equal(second?.operStatus, 5);
});

test("uses per-volume allocation units and excludes swap from RAM and disk usage", () => {
  const values: Varbind[] = [];
  for (const [index, kind, used] of [
    [1, 2, 2_000_000_000],
    [2, 3, 3],
    [3, 4, 0],
  ]) {
    values.push(
      {
        oid: `${hostOids.storage}.2.${index}`,
        type: ObjectType.OID,
        value: `1.3.6.1.2.1.25.2.1.${kind}`,
      },
      { oid: `${hostOids.storage}.4.${index}`, type: ObjectType.Integer, value: 4096 },
      { oid: `${hostOids.storage}.5.${index}`, type: ObjectType.Integer, value: 2_000_000_000 },
      { oid: `${hostOids.storage}.6.${index}`, type: ObjectType.Integer, value: used ?? 0 },
    );
  }
  const { memory, disks } = storageMetrics(new Map(values.map((value) => [value.oid, value])));
  assert.deepEqual(memory, { totalBytes: 8_192_000_000_000n, usedBytes: 8_192_000_000_000n });
  assert.deepEqual(
    disks.map((disk) => [disk.index, disk.usedBytes]),
    [[3, 0n]],
  );
});

test("reads Cisco fallback CPU and ignores invalid memory pools", () => {
  const values: Varbind[] = [
    { oid: `${hostOids.ciscoCpu}.1`, type: ObjectType.Gauge, value: 12 },
    { oid: `${hostOids.ciscoCpu}.2`, type: ObjectType.Gauge, value: 28 },
    { oid: `${hostOids.ciscoMemory}.4.1`, type: ObjectType.Integer, value: 1 },
    { oid: `${hostOids.ciscoMemory}.5.1`, type: ObjectType.Gauge, value: 1024 },
    { oid: `${hostOids.ciscoMemory}.6.1`, type: ObjectType.Gauge, value: 2048 },
    { oid: `${hostOids.ciscoMemory}.4.2`, type: ObjectType.Integer, value: 2 },
    { oid: `${hostOids.ciscoMemory}.5.2`, type: ObjectType.Gauge, value: 4096 },
    { oid: `${hostOids.ciscoMemory}.6.2`, type: ObjectType.Gauge, value: 4096 },
  ];
  const indexes = new Map(values.map((value) => [value.oid, value]));
  assert.equal(cpuPercent(indexes), 20);
  assert.deepEqual(ciscoMemory(indexes), { usedBytes: 1024n, totalBytes: 3072n });
});
