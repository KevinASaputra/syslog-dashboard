import * as snmp from "net-snmp";

export type PollFailure =
  | "configuration"
  | "authentication"
  | "request_timeout"
  | "poll_timeout"
  | "network"
  | "response"
  | "walk_incomplete"
  | "inventory_inconsistent";

export type TransportStatus = "unknown" | "reachable" | "unreachable";
export type AuthenticationStatus = "unknown" | "authenticated" | "failed" | "not_applicable";
export type MetricStatus = "unknown" | "available" | "partial" | "unavailable";

export class SnmpPollError extends Error {
  constructor(
    readonly code: PollFailure,
    readonly transportStatus: TransportStatus = "unknown",
    readonly authenticationStatus: AuthenticationStatus = "unknown",
  ) {
    super(code);
    this.name = "SnmpPollError";
  }
}

export function requestFailure(error: unknown, version: "v2c" | "v3"): SnmpPollError {
  const unverified = version === "v2c" ? "not_applicable" : "unknown";
  if (error instanceof SnmpPollError)
    return version === "v2c"
      ? new SnmpPollError(error.code, error.transportStatus, unverified)
      : error;
  if (error instanceof snmp.ResponseInvalidError) {
    if (
      version === "v2c" &&
      (error.code === snmp.ResponseInvalidCode.ECommunityNoMatch ||
        error.code === snmp.ResponseInvalidCode.EVersionNoMatch ||
        error.code === snmp.ResponseInvalidCode.EUnknownPduType)
    ) {
      // A matching request ID alone does not confirm a valid agent response.
      return new SnmpPollError("response", "unknown", unverified);
    }
    if (
      version === "v3" &&
      (error.code === snmp.ResponseInvalidCode.EAuthFailure ||
        error.code === snmp.ResponseInvalidCode.ECouldNotDecrypt)
    ) {
      // The library also maps SNMP engine/time synchronization reports to EAuthFailure.
      const synchronization =
        error.message === "Not In Time Window" || error.message === "Unknown Engine ID";
      if (!synchronization) return new SnmpPollError("authentication", "reachable", "failed");
    }
    return new SnmpPollError("response", "reachable", unverified);
  }
  if (error instanceof snmp.RequestFailedError)
    return new SnmpPollError(
      "response",
      "reachable",
      version === "v3" ? "authenticated" : "not_applicable",
    );
  if (error instanceof Error && error.name === "RequestTimedOutError")
    return new SnmpPollError("request_timeout", "unreachable", unverified);
  return new SnmpPollError("network", "unreachable", unverified);
}

export function request<T>(
  signal: AbortSignal,
  send: (finish: (error: Error | null, value?: T) => void) => void,
): Promise<{ value: T; observedAt: Date }> {
  let abort: (() => void) | undefined;
  const pending = new Promise<{ value: T; observedAt: Date }>((resolve, reject) => {
    signal.throwIfAborted();
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    send((error, value) => {
      if (error) reject(error);
      else if (value === undefined) reject(new SnmpPollError("response", "reachable"));
      else resolve({ value, observedAt: new Date() });
    });
  });
  return pending.finally(() => {
    if (abort) signal.removeEventListener("abort", abort);
  });
}

export async function walkSubtree(
  session: Pick<snmp.Session, "getBulk">,
  root: string,
  signal: AbortSignal,
  observe: (varbind: snmp.Varbind, observedAt: Date) => void,
): Promise<"complete" | "unsupported"> {
  let cursor = root;
  for (;;) {
    const { value, observedAt } = await request<(snmp.Varbind | snmp.Varbind[])[]>(
      signal,
      (finish) => session.getBulk([cursor], 0, 15, finish),
    );
    const page = value[0];
    if (!Array.isArray(page) || !page.length)
      throw new SnmpPollError("walk_incomplete", "reachable");
    for (const varbind of page) {
      if (varbind.type === snmp.ObjectType.EndOfMibView) return "complete";
      if (snmp.isVarbindError(varbind)) {
        if (cursor === root) return "unsupported";
        throw new SnmpPollError("walk_incomplete", "reachable");
      }
      if (!varbind.oid.startsWith(`${root}.`)) return "complete";
      observe(varbind, observedAt);
      cursor = varbind.oid;
    }
  }
}
