import { describe, expect, test } from "bun:test";
import { parsePagination } from "./pagination";

describe("pagination bounds", () => {
  test("uses defaults when parameters are absent or malformed", () => {
    expect(parsePagination(new URLSearchParams())).toEqual({ page: 1, pageSize: 25 });
    expect(parsePagination(new URLSearchParams("page=nope&pageSize=NaN"))).toEqual({
      page: 1,
      pageSize: 25,
    });
  });

  test("clamps page and page size to safe bounds", () => {
    expect(parsePagination(new URLSearchParams("page=0&pageSize=0"))).toEqual({
      page: 1,
      pageSize: 1,
    });
    expect(parsePagination(new URLSearchParams("page=-5&pageSize=500"))).toEqual({
      page: 1,
      pageSize: 100,
    });
    expect(parsePagination(new URLSearchParams("page=3&pageSize=50"))).toEqual({
      page: 3,
      pageSize: 50,
    });
  });
});
