import * as snmp from "net-snmp";

export interface SnmpDeviceConfig {
  host: string;
  port?: number;
  username: string;
  securityLevel: "authNoPriv" | "authPriv";
  authProtocol: "sha" | "sha256" | "sha384" | "sha512";
  authKey: string;
  privacyProtocol?: "aes";
  privacyKey?: string;
}

export interface InterfaceMetric {
  index: number;
  name: string | null;
  description: string | null;
  adminStatus: number | null;
  operStatus: number | null;
  inOctets: bigint | null;
  outOctets: bigint | null;
}

export interface DevicePollResult {
  sysName: string | null;
  sysDescr: string | null;
  uptimeTicks: bigint | null;
  interfaces: InterfaceMetric[];
}

function walk(session: snmp.Session, oid: string): Promise<snmp.Varbind[]> {
  const { promise, resolve, reject } = Promise.withResolvers<snmp.Varbind[]>();
  const values: snmp.Varbind[] = [];
  session.subtree(
    oid,
    25,
    (varbinds) => values.push(...varbinds),
    (error) => (error ? reject(error) : resolve(values)),
  );
  return promise;
}

function read(session: snmp.Session, oids: string[]): Promise<snmp.Varbind[]> {
  const { promise, resolve, reject } = Promise.withResolvers<snmp.Varbind[]>();
  session.get(oids, (error, varbinds) => {
    if (error) reject(error);
    else if (varbinds) resolve(varbinds);
    else reject(new Error("SNMP response is empty"));
  });
  return promise;
}

export async function pollDevice(
  config: SnmpDeviceConfig,
  timeoutMs = 3000,
): Promise<DevicePollResult> {
  if (!config.authKey || (config.securityLevel === "authPriv" && !config.privacyKey))
    throw new Error("SNMPv3 credentials incomplete");
  const user: snmp.User = {
    name: config.username,
    level:
      config.securityLevel === "authPriv"
        ? snmp.SecurityLevel.authPriv
        : snmp.SecurityLevel.authNoPriv,
    authProtocol: snmp.AuthProtocols[config.authProtocol],
    authKey: config.authKey,
    ...(config.securityLevel === "authPriv"
      ? { privProtocol: snmp.PrivProtocols.aes, privKey: config.privacyKey! }
      : {}),
  };
  const session = snmp.createV3Session(config.host, user, {
    port: config.port ?? 161,
    timeout: timeoutMs,
    retries: 0,
  });
  try {
    const [system, names, descriptions, admin, oper, input, output] = await Promise.all([
      read(session, ["1.3.6.1.2.1.1.5.0", "1.3.6.1.2.1.1.1.0", "1.3.6.1.2.1.1.3.0"]),
      walk(session, "1.3.6.1.2.1.31.1.1.1.1"),
      walk(session, "1.3.6.1.2.1.2.2.1.2"),
      walk(session, "1.3.6.1.2.1.2.2.1.7"),
      walk(session, "1.3.6.1.2.1.2.2.1.8"),
      walk(session, "1.3.6.1.2.1.31.1.1.1.6"),
      walk(session, "1.3.6.1.2.1.31.1.1.1.10"),
    ]);
    const map = (values: snmp.Varbind[]) =>
      new Map(values.map((v) => [Number(v.oid.split(".").at(-1)), v.value]));
    const nameMap = map(names);
    const descriptionMap = map(descriptions);
    const adminMap = map(admin);
    const operMap = map(oper);
    const inMap = map(input);
    const outMap = map(output);
    return {
      sysName: String(system[0]?.value ?? "") || null,
      sysDescr: String(system[1]?.value ?? "") || null,
      uptimeTicks: system[2]?.value === undefined ? null : BigInt(String(system[2].value)),
      interfaces: [...nameMap].map(([index, value]) => ({
        index,
        name: String(value),
        description: descriptionMap.has(index) ? String(descriptionMap.get(index)) : null,
        adminStatus: adminMap.has(index) ? Number(adminMap.get(index)) : null,
        operStatus: operMap.has(index) ? Number(operMap.get(index)) : null,
        inOctets: inMap.has(index) ? BigInt(String(inMap.get(index))) : null,
        outOctets: outMap.has(index) ? BigInt(String(outMap.get(index))) : null,
      })),
    };
  } finally {
    session.close();
  }
}
