import * as snmp from "net-snmp";

export function unsignedValue(
  varbind: snmp.Varbind | undefined,
  type: snmp.ObjectType,
): bigint | null {
  if (!varbind || snmp.isVarbindError(varbind) || varbind.type !== type) return null;
  const { value } = varbind;
  let parsed: bigint;
  if (Buffer.isBuffer(value) && type === snmp.ObjectType.Counter64) {
    // net-snmp returns the BER bytes, which can have an extra leading zero.
    if (!value.length || value.length > 9 || (value.length === 9 && value[0] !== 0)) return null;
    parsed = BigInt(`0x${value.toString("hex")}`);
  } else if (typeof value === "bigint") {
    parsed = value;
  } else if (typeof value === "number" && Number.isSafeInteger(value)) {
    parsed = BigInt(value);
  } else if (typeof value === "string" && /^[0-9]{1,20}$/.test(value)) {
    parsed = BigInt(value);
  } else {
    return null;
  }
  const bits =
    type === snmp.ObjectType.Counter64 ? 64n : type === snmp.ObjectType.Integer ? 31n : 32n;
  const limit = 1n << bits;
  return parsed >= 0n && parsed < limit ? parsed : null;
}

export function textValue(varbind: snmp.Varbind | undefined): string | null {
  if (!varbind || snmp.isVarbindError(varbind) || varbind.type !== snmp.ObjectType.OctetString)
    return null;
  const value = Buffer.isBuffer(varbind.value) ? varbind.value.toString("utf8") : varbind.value;
  return typeof value === "string" ? value.replaceAll("\0", "").trim() || null : null;
}

export function objectId(varbind: snmp.Varbind | undefined): string | null {
  if (
    !varbind ||
    snmp.isVarbindError(varbind) ||
    varbind.type !== snmp.ObjectType.OID ||
    typeof varbind.value !== "string"
  )
    return null;
  const value = varbind.value.replace(/^\./, "");
  return /^\d+(\.\d+)+$/.test(value) ? value : null;
}

export function indexedRows<T>(
  values: Iterable<snmp.Varbind>,
  root: string,
  decode: (varbind: snmp.Varbind) => T | null,
): Map<number, T> {
  const rows = new Map<number, T>();
  for (const value of values) {
    if (!value.oid.startsWith(`${root}.`)) continue;
    const suffix = value.oid.slice(root.length + 1);
    if (!/^[1-9]\d{0,9}$/.test(suffix)) continue;
    const index = Number(suffix);
    if (index > 2_147_483_647) continue;
    const decoded = decode(value);
    if (decoded !== null) rows.set(index, decoded);
  }
  return rows;
}
