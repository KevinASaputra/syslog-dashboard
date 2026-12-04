import { ObjectType, type Varbind } from "net-snmp";
import { indexedRows, objectId, textValue, unsignedValue } from "./varbinds.ts";

const ifEntry = "1.3.6.1.2.1.2.2.1";
const ifXEntry = "1.3.6.1.2.1.31.1.1.1";
export const interfaceOids = {
  index: `${ifEntry}.1`,
  description: `${ifEntry}.2`,
  adminStatus: `${ifEntry}.7`,
  operStatus: `${ifEntry}.8`,
  lastChange: `${ifEntry}.9`,
  name: `${ifXEntry}.1`,
  in64: `${ifXEntry}.6`,
  out64: `${ifXEntry}.10`,
  highSpeed: `${ifXEntry}.15`,
  discontinuity: `${ifXEntry}.19`,
};
export const legacyInterfaceOids = {
  speed: `${ifEntry}.5`,
  in32: `${ifEntry}.10`,
  out32: `${ifEntry}.16`,
};

const storageEntry = "1.3.6.1.2.1.25.2.3.1";
const ciscoMemoryEntry = "1.3.6.1.4.1.9.9.48.1.1.1";
export const hostOids = {
  cpu: "1.3.6.1.2.1.25.3.3.1.2",
  storage: storageEntry,
  ciscoCpu: "1.3.6.1.4.1.9.9.109.1.1.1.1.7",
  ciscoMemory: ciscoMemoryEntry,
};
const storageTypes = "1.3.6.1.2.1.25.2.1";
const diskTypes = new Set([4, 5, 6, 7, 9, 10].map((type) => `${storageTypes}.${type}`));

export interface InterfaceMetric {
  index: number;
  name: string | null;
  description: string | null;
  adminStatus: number | null;
  operStatus: number | null;
  lastChangeTicks: bigint | null;
  inOctets: bigint | null;
  outOctets: bigint | null;
  inObservedAt: Date | null;
  outObservedAt: Date | null;
  inCounterBits: 32 | 64 | null;
  outCounterBits: 32 | 64 | null;
  speedBps: number | null;
  discontinuityTicks: bigint | null;
}

export interface CapacityMetric {
  totalBytes: bigint;
  usedBytes: bigint;
}

export interface DiskMetric extends CapacityMetric {
  index: number;
  name: string | null;
}

function status(value: Varbind | undefined, max: bigint): number | null {
  const number = unsignedValue(value, ObjectType.Integer);
  return number !== null && number >= 1n && number <= max ? Number(number) : null;
}

type VarbindMap = Map<string, Varbind>;

export function interfaceMetrics(
  values: VarbindMap,
  observedAt = new Map<string, Date>(),
): InterfaceMetric[] {
  const indexes = new Set<number>();
  for (const root of [...Object.values(interfaceOids), ...Object.values(legacyInterfaceOids)]) {
    for (const index of indexedRows(values.values(), root, (value) => value).keys())
      indexes.add(index);
  }

  return [...indexes]
    .sort((a, b) => a - b)
    .map((index) => {
      const get = (oid: string) => values.get(`${oid}.${index}`);
      const description = textValue(get(interfaceOids.description));
      const in64 = unsignedValue(get(interfaceOids.in64), ObjectType.Counter64);
      const out64 = unsignedValue(get(interfaceOids.out64), ObjectType.Counter64);
      const in32 = unsignedValue(get(legacyInterfaceOids.in32), ObjectType.Counter);
      const out32 = unsignedValue(get(legacyInterfaceOids.out32), ObjectType.Counter);
      const highSpeed = unsignedValue(get(interfaceOids.highSpeed), ObjectType.Gauge);
      const speed = unsignedValue(get(legacyInterfaceOids.speed), ObjectType.Gauge);
      // ifSpeed saturates at the maximum Gauge32 when the link exceeds its range.
      const exactSpeed = speed && speed < 4_294_967_295n ? Number(speed) : null;
      return {
        index,
        name: textValue(get(interfaceOids.name)) ?? description,
        description,
        adminStatus: status(get(interfaceOids.adminStatus), 3n),
        operStatus: status(get(interfaceOids.operStatus), 7n),
        lastChangeTicks: unsignedValue(get(interfaceOids.lastChange), ObjectType.TimeTicks),
        inOctets: in64 ?? in32,
        outOctets: out64 ?? out32,
        inObservedAt:
          in64 !== null || in32 !== null
            ? (observedAt.get(
                `${in64 !== null ? interfaceOids.in64 : legacyInterfaceOids.in32}.${index}`,
              ) ?? null)
            : null,
        outObservedAt:
          out64 !== null || out32 !== null
            ? (observedAt.get(
                `${out64 !== null ? interfaceOids.out64 : legacyInterfaceOids.out32}.${index}`,
              ) ?? null)
            : null,
        inCounterBits: in64 !== null ? 64 : in32 !== null ? 32 : null,
        outCounterBits: out64 !== null ? 64 : out32 !== null ? 32 : null,
        speedBps: exactSpeed ?? (highSpeed ? Number(highSpeed) * 1_000_000 : null),
        discontinuityTicks: unsignedValue(get(interfaceOids.discontinuity), ObjectType.TimeTicks),
      };
    });
}

function averageCpu(values: VarbindMap, oid: string, type: ObjectType): number | null {
  const loads = indexedRows(values.values(), oid, (value) => {
    const load = unsignedValue(value, type);
    return load !== null && load <= 100n ? Number(load) : null;
  });
  if (!loads.size) return null;
  const total = [...loads.values()].reduce((sum, load) => sum + load, 0);
  return total / loads.size;
}

export function cpuPercent(values: VarbindMap): number | null {
  return (
    averageCpu(values, hostOids.cpu, ObjectType.Integer) ??
    averageCpu(values, hostOids.ciscoCpu, ObjectType.Gauge)
  );
}

export function storageMetrics(values: VarbindMap): {
  memory: CapacityMetric | null;
  disks: DiskMetric[];
} {
  let memory: CapacityMetric | null = null;
  const disks: DiskMetric[] = [];
  const types = indexedRows(values.values(), `${storageEntry}.2`, objectId);
  for (const [index, type] of types) {
    if (type !== `${storageTypes}.2` && !diskTypes.has(type)) continue;
    const read = (column: number) =>
      unsignedValue(values.get(`${storageEntry}.${column}.${index}`), ObjectType.Integer);
    const units = read(4);
    const size = read(5);
    const used = read(6);
    if (!units || !size || used === null || used > size) continue;
    const capacity = { totalBytes: units * size, usedBytes: units * used };
    if (type === `${storageTypes}.2`) {
      // Use the largest physical-memory row when an agent exposes several views.
      if (!memory || capacity.totalBytes > memory.totalBytes) memory = capacity;
    } else {
      disks.push({
        index,
        name: textValue(values.get(`${storageEntry}.3.${index}`)),
        ...capacity,
      });
    }
  }
  return { memory, disks: disks.sort((a, b) => a.index - b.index) };
}

export function ciscoMemory(values: VarbindMap): CapacityMetric | null {
  const pools = indexedRows(values.values(), `${ciscoMemoryEntry}.5`, (value) =>
    unsignedValue(value, ObjectType.Gauge),
  );
  let usedBytes = 0n;
  let totalBytes = 0n;
  for (const [index, used] of pools) {
    const valid = unsignedValue(values.get(`${ciscoMemoryEntry}.4.${index}`), ObjectType.Integer);
    const free = unsignedValue(values.get(`${ciscoMemoryEntry}.6.${index}`), ObjectType.Gauge);
    if (valid !== 1n || free === null) continue;
    usedBytes += used;
    totalBytes += used + free;
  }
  return totalBytes > 0n ? { totalBytes, usedBytes } : null;
}
