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

export function transitionStatus(
  previous: DeviceStatus,
  current: DeviceStatus,
): { previous: DeviceStatus; current: DeviceStatus } | null {
  return previous === current ? null : { previous, current };
}
