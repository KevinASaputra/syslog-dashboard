import { describe, expect, test } from "bun:test";
import { can, type Permission, type Role } from "./auth.js";

describe("role permissions", () => {
  test("admin can use every permission", () => {
    const permissions: Permission[] = [
      "users:manage",
      "devices:read",
      "devices:write",
      "logs:read",
      "dashboard:read",
    ];
    for (const permission of permissions) expect(can("admin", permission)).toBe(true);
  });

  test("operator can manage devices but not users", () => {
    expect(can("operator", "devices:read")).toBe(true);
    expect(can("operator", "devices:write")).toBe(true);
    expect(can("operator", "logs:read")).toBe(true);
    expect(can("operator", "dashboard:read")).toBe(true);
    expect(can("operator", "users:manage")).toBe(false);
  });

  test("viewer can read monitoring only", () => {
    const readable: Permission[] = ["devices:read", "logs:read", "dashboard:read"];
    for (const permission of readable) expect(can("viewer", permission)).toBe(true);
    expect(can("viewer", "devices:write")).toBe(false);
    expect(can("viewer", "users:manage")).toBe(false);
  });

  test("invalid roles fail closed", () => {
    expect(can("unknown" as Role, "dashboard:read")).toBe(false);
  });
});
