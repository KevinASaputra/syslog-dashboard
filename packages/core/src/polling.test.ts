import { describe, expect, test } from "bun:test";

import { calculateRate, transitionStatus } from "./polling.js";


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
    expect(calculateRate({ previous: 0n, current: BigInt(Number.MAX_VALUE) * 1000000000000000000n, elapsedMs: 1 })).toBeNull();
  });
});
