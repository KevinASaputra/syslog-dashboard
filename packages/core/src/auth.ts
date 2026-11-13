export type Role = "admin" | "operator" | "viewer";

export type Permission =
  | "users:manage"
  | "devices:read"
  | "devices:write"
  | "logs:read"
  | "dashboard:read";

const permissions: Record<Role, Partial<Record<Permission, true>>> = {
  admin: {
    "users:manage": true,
    "devices:read": true,
    "devices:write": true,
    "logs:read": true,
    "dashboard:read": true,
  },
  operator: {
    "devices:read": true,
    "devices:write": true,
    "logs:read": true,
    "dashboard:read": true,
  },
  viewer: { "devices:read": true, "logs:read": true, "dashboard:read": true },
};

export function can(role: Role, permission: Permission): boolean {
  return permissions[role]?.[permission] === true;
}
