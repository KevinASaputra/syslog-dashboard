export type DeviceStatus = "unknown" | "up" | "down";

export function calculateRate(input: {
  previous: bigint;
  current: bigint;
  elapsedMs: number;
}): number | null {
  if (!Number.isFinite(input.elapsedMs) || input.elapsedMs <= 0 || input.current < input.previous)
    return null;
  const delta = input.current - input.previous;
  const rate = Number(delta) / (input.elapsedMs / 1000);
  return Number.isFinite(rate) ? rate : null;
}

interface CounterSample {
  octets: bigint | null;
  bits: 32 | 64 | null;
  uptimeTicks: bigint | null;
  hostUptimeTicks: bigint | null;
  discontinuityTicks: bigint | null;
  speedBps: number | null;
  lastChangeTicks?: bigint | null;
  operStatus?: number | null;
}

function uptimeDecreased(previous: bigint | null, current: bigint | null): boolean {
  return previous !== null && current !== null && current < previous;
}

export function calculateCounterRate(
  previous: CounterSample,
  current: CounterSample,
  elapsedMs: number,
): number | null {
  if (
    previous.octets === null ||
    current.octets === null ||
    previous.bits === null ||
    previous.bits !== current.bits ||
    previous.discontinuityTicks !== current.discontinuityTicks ||
    previous.lastChangeTicks !== current.lastChangeTicks ||
    previous.operStatus !== current.operStatus ||
    uptimeDecreased(previous.uptimeTicks, current.uptimeTicks) ||
    uptimeDecreased(previous.hostUptimeTicks, current.hostUptimeTicks) ||
    !Number.isSafeInteger(elapsedMs) ||
    elapsedMs <= 0
  )
    return null;

  const modulus = 1n << BigInt(current.bits);
  if (
    previous.octets < 0n ||
    previous.octets >= modulus ||
    current.octets < 0n ||
    current.octets >= modulus
  )
    return null;
  const speed = Math.max(previous.speedBps ?? 0, current.speedBps ?? 0);
  const maxOctets =
    Number.isSafeInteger(speed) && speed > 0 ? (BigInt(speed) * BigInt(elapsedMs)) / 8000n : null;
  if ((maxOctets === null && current.bits === 32) || (maxOctets !== null && maxOctets >= modulus))
    return null;

  let octets = current.octets;
  if (octets < previous.octets) {
    if (current.discontinuityTicks === null || maxOctets === null) return null;
    octets += modulus;
  }

  if (maxOctets !== null && octets - previous.octets > maxOctets) return null;
  return calculateRate({ previous: previous.octets, current: octets, elapsedMs });
}

export function pollRetryDelay(failures: number, baseMs: number, maxMs: number): number {
  return Math.min(maxMs, baseMs * 2 ** Math.max(0, failures - 1));
}

export function transitionStatus(
  previous: DeviceStatus,
  current: DeviceStatus,
): { previous: DeviceStatus; current: DeviceStatus } | null {
  return previous === current ? null : { previous, current };
}
