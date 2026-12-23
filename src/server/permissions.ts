import type { AuthenticatedUser, UserRole } from "./types.js";

export const ROLE_PERMISSIONS: Record<UserRole, Set<string>> = {
  SUPER_ADMIN: new Set([
    "machines",
    "production_records",
    "incidents",
    "maintenance_records",
    "work_orders",
    "spare_parts",
    "notifications",
    "data_quality_metrics",
    "system_audit_logs",
    "sops",
  ]),
  ADMIN: new Set([
    "machines",
    "production_records",
    "incidents",
    "maintenance_records",
    "work_orders",
    "spare_parts",
    "notifications",
    "data_quality_metrics",
    "system_audit_logs",
    "sops",
  ]),
  MANAGER_SUPERVISOR: new Set([
    "machines",
    "production_records",
    "incidents",
    "maintenance_records",
    "work_orders",
    "spare_parts",
    "notifications",
    "system_audit_logs",
    "sops",
  ]),
  PRODUCTION_PLANNER: new Set([
    "machines",
    "production_records",
    "incidents",
    "maintenance_records",
    "work_orders",
    "notifications",
    "sops",
  ]),
  TECHNICIAN: new Set([
    "machines",
    "incidents",
    "maintenance_records",
    "work_orders",
    "notifications",
    "sops",
  ]),
};

export function canAccessTable(role: string, table: string): boolean {
  const allowed = ROLE_PERMISSIONS[role as UserRole];
  if (!allowed) return false;
  return allowed.has(table);
}

export function getAuthorizedFactoryId(user: AuthenticatedUser): string | null {
  const { role, factory_id } = user;

  if (!(role in ROLE_PERMISSIONS)) {
    throw new Error("PermissionError: Unauthorized user role");
  }

  if (role === "SUPER_ADMIN") {
    return factory_id;
  }

  if (!factory_id) {
    throw new Error("PermissionError: Factory assignment required");
  }

  return factory_id;
}

export function authorizeTableAccess(
  user: AuthenticatedUser,
  table: string
): string | null {
  if (!canAccessTable(user.role, table)) {
    throw new Error(`PermissionError: Role ${user.role} cannot access ${table}`);
  }
  return getAuthorizedFactoryId(user);
}
