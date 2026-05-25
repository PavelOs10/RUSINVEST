import { CompanyType, UserRole } from "@prisma/client";

export const ALL_MANAGEABLE_ROLES: UserRole[] = [
  "admin",
  "dispatcher",
  "shipper",
  "carrier_owner",
  "driver_light",
  "shipping_line",
];

export const DISPATCHER_MANAGEABLE_ROLES: UserRole[] = [
  "shipper",
  "carrier_owner",
  "driver_light",
  "shipping_line",
];

export function getManageableRoles(actorRole: UserRole): UserRole[] {
  if (actorRole === "admin") return ALL_MANAGEABLE_ROLES;
  if (actorRole === "dispatcher") return DISPATCHER_MANAGEABLE_ROLES;
  return [];
}

export function canManageRole(actorRole: UserRole, targetRole: UserRole) {
  return getManageableRoles(actorRole).includes(targetRole);
}

export function companyTypesForRole(role: UserRole): CompanyType[] {
  switch (role) {
    case "admin":
    case "dispatcher":
      return ["platform_operator"];
    case "shipper":
      return ["shipper", "mixed"];
    case "carrier_owner":
    case "driver_light":
      return ["carrier", "mixed"];
    case "shipping_line":
      return ["shipping_line"];
    default:
      return [];
  }
}

export function defaultPassword() {
  return "demo123";
}
