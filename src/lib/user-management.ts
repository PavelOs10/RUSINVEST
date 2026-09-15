import { CompanyType, CompanyStaffRole, UserRole } from "@prisma/client";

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

/** P1: компании заказчика/перевозчика сами заводят сотрудников с собственным логином —
 * только внутри своей компании и только с ролями, соответствующими её типу. */
export const SHIPPER_COMPANY_MANAGEABLE_ROLES: UserRole[] = ["shipper"];
export const CARRIER_COMPANY_MANAGEABLE_ROLES: UserRole[] = ["carrier_owner", "driver_light"];

export const COMPANY_STAFF_ROLES: CompanyStaffRole[] = [
  "director",
  "dispatcher",
  "driver",
  "administrator",
  "accountant",
];

export function resolveStaffRole(params: {
  companyType: string;
  staffRole?: string | null;
  fallbackRole: UserRole;
}): {
  role: UserRole;
  staffRole: CompanyStaffRole | null;
  canManageFinance: boolean;
  canViewFinance: boolean;
  canCreateOrders: boolean;
} {
  const staff = (params.staffRole || "") as CompanyStaffRole | "";
  if (params.companyType === "carrier" || params.companyType === "mixed") {
    if (staff === "driver") {
      return {
        role: "driver_light",
        staffRole: "driver",
        canManageFinance: false,
        canViewFinance: false,
        canCreateOrders: false,
      };
    }
    if (staff === "dispatcher") {
      return {
        role: "carrier_owner",
        staffRole: "dispatcher",
        canManageFinance: false,
        canViewFinance: true,
        canCreateOrders: true,
      };
    }
    if (staff === "administrator") {
      return {
        role: "carrier_owner",
        staffRole: "administrator",
        canManageFinance: true,
        canViewFinance: true,
        canCreateOrders: true,
      };
    }
    if (staff === "director") {
      return {
        role: "carrier_owner",
        staffRole: "director",
        canManageFinance: true,
        canViewFinance: true,
        canCreateOrders: true,
      };
    }
  }
  if (params.companyType === "shipper" || params.companyType === "mixed") {
    if (staff === "dispatcher") {
      return {
        role: "shipper",
        staffRole: "dispatcher",
        canManageFinance: false,
        canViewFinance: true,
        canCreateOrders: true,
      };
    }
    if (staff === "administrator") {
      return {
        role: "shipper",
        staffRole: "administrator",
        canManageFinance: true,
        canViewFinance: true,
        canCreateOrders: true,
      };
    }
    if (staff === "director") {
      return {
        role: "shipper",
        staffRole: "director",
        canManageFinance: true,
        canViewFinance: true,
        canCreateOrders: true,
      };
    }
    if (staff === "accountant") {
      return {
        role: "shipper",
        staffRole: "accountant",
        canManageFinance: true,
        canViewFinance: true,
        canCreateOrders: false,
      };
    }
  }
  return {
    role: params.fallbackRole,
    staffRole: staff || null,
    canManageFinance: true,
    canViewFinance: true,
    canCreateOrders: true,
  };
}

export const COMPANY_SELF_SERVICE_ROLES: UserRole[] = ["shipper", "carrier_owner"];

export function isCompanySelfServiceRole(role: UserRole) {
  return COMPANY_SELF_SERVICE_ROLES.includes(role);
}

export function getManageableRoles(actorRole: UserRole): UserRole[] {
  if (actorRole === "admin") return ALL_MANAGEABLE_ROLES;
  if (actorRole === "dispatcher") return DISPATCHER_MANAGEABLE_ROLES;
  if (actorRole === "shipper") return SHIPPER_COMPANY_MANAGEABLE_ROLES;
  if (actorRole === "carrier_owner") return CARRIER_COMPANY_MANAGEABLE_ROLES;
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

/** Сотрудник ТК с правом управления перевозками: владелец, директор, администратор, диспетчер ТК. */
export function canManageCarrierTransport(session: {
  role: string;
  staffRole?: string | null;
}) {
  if (session.role !== "carrier_owner") return false;
  if (session.staffRole === "driver") return false;
  return true;
}

/** Роль первого пользователя компании при её создании/самостоятельной регистрации. */
export function roleForCompanyType(companyType: CompanyType | string): UserRole | null {
  switch (companyType) {
    case "carrier":
      return "carrier_owner";
    case "shipper":
      return "shipper";
    case "shipping_line":
      return "shipping_line";
    default:
      return null;
  }
}

/** Типы компаний, доступные для самостоятельной регистрации на главной странице входа. */
export const SELF_REGISTRATION_COMPANY_TYPES: CompanyType[] = ["carrier", "shipper"];
