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
export type AuthenticationStatus = "unknown" | "authenticated" | "failed";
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

export function requestFailure(error: unknown): SnmpPollError {
  if (error instanceof SnmpPollError) return error;
  if (error instanceof snmp.ResponseInvalidError) {
    if (
      error.code === snmp.ResponseInvalidCode.EAuthFailure ||
      error.code === snmp.ResponseInvalidCode.ECouldNotDecrypt
    ) {
      // The library also maps SNMP engine/time synchronization reports to EAuthFailure.
      const synchronization =
        error.message === "Not In Time Window" || error.message === "Unknown Engine ID";
      if (!synchronization) return new SnmpPollError("authentication", "reachable", "failed");
    }
    return new SnmpPollError("response", "reachable");
  }
  if (error instanceof snmp.RequestFailedError)
    return new SnmpPollError("response", "reachable", "authenticated");
  if (error instanceof Error && error.name === "RequestTimedOutError")
    return new SnmpPollError("request_timeout", "unreachable");
  return new SnmpPollError("network", "unreachable");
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
