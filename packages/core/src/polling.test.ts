import { describe, expect, test } from "bun:test";

import {
  calculateCounterRate,
  calculateRate,
  pollRetryDelay,
  transitionStatus,
} from "./polling.js";

describe("calculateRate", () => {
  test("calculates rates from 64-bit counters", () => {
    expect(
      calculateRate({ previous: 5_000_000_000n, current: 5_000_000_800n, elapsedMs: 2_000 }),
    ).toBe(400);
  });

  test("returns null after counter reset or invalid elapsed time", () => {
    expect(calculateRate({ previous: 900n, current: 20n, elapsedMs: 1_000 })).toBeNull();
    expect(calculateRate({ previous: 1n, current: 2n, elapsedMs: 0 })).toBeNull();
  });
});

describe("transitionStatus", () => {
  test("emits event only when reachability changes", () => {
    expect(transitionStatus("unknown", "up")).toEqual({ previous: "unknown", current: "up" });
    expect(transitionStatus("up", "up")).toBeNull();
    expect(transitionStatus("down", "up")).toEqual({ previous: "down", current: "up" });
  });
});
describe("rate boundaries", () => {
  test("returns null for non-finite elapsed time and overflowing rates", () => {
    expect(calculateRate({ previous: 0n, current: 1n, elapsedMs: Number.NaN })).toBeNull();
    expect(
      calculateRate({
        previous: 0n,
        current: BigInt(Number.MAX_VALUE) * 1000000000000000000n,
        elapsedMs: 1,
      }),
    ).toBeNull();
  });
});

describe("calculateCounterRate", () => {
  const counter = {
    octets: 5_000_000_000n,
    bits: 64 as const,
    uptimeTicks: 6000n,
    hostUptimeTicks: 12_000n,
    discontinuityTicks: 0n,
    speedBps: 100_000_000,
  };

  test("computes a rate only for comparable samples", () => {
    const current = { ...counter, octets: counter.octets + 800n, uptimeTicks: 6200n };
    expect(calculateCounterRate(counter, current, 2000)).toBe(400);
    expect(calculateCounterRate(counter, { ...current, bits: 32 }, 2000)).toBeNull();
    expect(
      calculateCounterRate(counter, { ...current, discontinuityTicks: 6100n }, 2000),
    ).toBeNull();
    expect(calculateCounterRate(counter, { ...current, uptimeTicks: 200n }, 2000)).toBeNull();
    expect(calculateCounterRate(counter, { ...current, hostUptimeTicks: 200n }, 2000)).toBeNull();
    expect(calculateCounterRate(counter, { ...current, octets: null }, 2000)).toBeNull();
  });

  test("allows a plausible 32-bit wrap with continuity and rejects ambiguous intervals", () => {
    const previous = { ...counter, octets: (1n << 32n) - 300n, bits: 32 as const };
    const current = { ...previous, octets: 500n, uptimeTicks: 6200n };
    expect(calculateCounterRate(previous, current, 2000)).toBe(400);
    expect(calculateCounterRate(previous, current, 360_000)).toBeNull();
    expect(
      calculateCounterRate({ ...previous, speedBps: null }, { ...current, speedBps: null }, 2000),
    ).toBeNull();
    expect(
      calculateCounterRate(
        { ...previous, discontinuityTicks: null },
        { ...current, discontinuityTicks: null },
        2000,
      ),
    ).toBeNull();
  });

  test("uses exact 64-bit deltas and distinguishes plausible wraps from resets", () => {
    const previous = { ...counter, octets: (1n << 64n) - 300n };
    const current = { ...previous, octets: 500n, uptimeTicks: 6200n };
    expect(calculateCounterRate(previous, current, 2000)).toBe(400);
    expect(calculateCounterRate(counter, { ...current, octets: 500n }, 2000)).toBeNull();
    const almostFull = { ...previous, octets: previous.octets + 1n };
    expect(calculateCounterRate(previous, almostFull, 1000)).toBe(1);
  });

  test("rejects rates across a restart or a link state change even if counters increase", () => {
    const previous = { ...counter, lastChangeTicks: 10n, operStatus: 1 };
    const current = { ...previous, octets: previous.octets + 500n };
    expect(calculateCounterRate(previous, { ...current, lastChangeTicks: 6050n }, 2000)).toBeNull();
    expect(calculateCounterRate(previous, { ...current, operStatus: 2 }, 2000)).toBeNull();
  });
});

test("poll retries double and stop at the configured maximum", () => {
  expect([1, 2, 3, 4, 50].map((n) => pollRetryDelay(n, 500, 3_000))).toEqual([
    500, 1000, 2000, 3000, 3000,
  ]);
});
