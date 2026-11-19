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
    uptimeDecreased(previous.uptimeTicks, current.uptimeTicks) ||
    uptimeDecreased(previous.hostUptimeTicks, current.hostUptimeTicks)
  )
    return null;

  if (current.bits === 64)
    return calculateRate({ previous: previous.octets, current: current.octets, elapsedMs });

  const speed = Math.max(previous.speedBps ?? 0, current.speedBps ?? 0);
  const maxOctets = (speed * elapsedMs) / 8000;
  const modulus = 1n << 32n;
  if (speed <= 0 || maxOctets >= Number(modulus)) return null;

  let octets = current.octets;
  if (octets < previous.octets) {
    if (current.discontinuityTicks === null) return null;
    octets += modulus;
  }

  if (Number(octets - previous.octets) > maxOctets) return null;
  return calculateRate({ previous: previous.octets, current: octets, elapsedMs });
}

export function transitionStatus(
  previous: DeviceStatus,
  current: DeviceStatus,
): { previous: DeviceStatus; current: DeviceStatus } | null {
  return previous === current ? null : { previous, current };
}
