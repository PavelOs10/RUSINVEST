import type { Prisma } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";
import { DomainError } from "@/lib/domain-error";

export type ShipperStaffRole = "director" | "dispatcher" | "administrator" | "accountant";
export type ShipperPermissionId =
  | "orders.create"
  | "orders.view"
  | "finance.view"
  | "finance.manage"
  | "access.manage";

export const SHIPPER_STAFF_ROLES: ShipperStaffRole[] = [
  "director",
  "dispatcher",
  "administrator",
  "accountant",
];

export const SHIPPER_PERMISSION_MATRIX: Array<{
  id: string;
  label: string;
  director: boolean;
  dispatcher: boolean;
  administrator: boolean;
  accountant: boolean;
}> = [
  { id: "orders.create", label: "Создавать заявки", director: true, dispatcher: true, administrator: true, accountant: false },
  { id: "orders.view", label: "Смотреть заявки и рейсы", director: true, dispatcher: true, administrator: true, accountant: true },
  { id: "finance.view", label: "Смотреть лимит, счета, сверку", director: true, dispatcher: true, administrator: true, accountant: true },
  { id: "finance.manage", label: "Запрашивать лимит и согласовывать акты", director: true, dispatcher: false, administrator: true, accountant: true },
  { id: "access.manage", label: "Управлять сотрудниками и API", director: true, dispatcher: false, administrator: true, accountant: false },
];

export function parsePermissionOverrides(value: unknown): Record<string, boolean> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const allowed = new Set(SHIPPER_PERMISSION_MATRIX.map((row) => row.id));
  const out: Record<string, boolean> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!allowed.has(key as ShipperPermissionId) || typeof raw !== "boolean") continue;
    out[key] = raw;
  }
  return Object.keys(out).length ? out : null;
}

export function hasShipperPermission(
  session: {
    role: string;
    staffRole?: string | null;
    canCreateOrders?: boolean | null;
    permissionOverrides?: Record<string, boolean> | null;
  },
  permissionId: ShipperPermissionId
) {
  if (session.role === "admin" || session.role === "dispatcher") return true;
  if (session.role !== "shipper") return false;
  const overrides = session.permissionOverrides;
  if (overrides && Object.prototype.hasOwnProperty.call(overrides, permissionId)) {
    return Boolean(overrides[permissionId]);
  }
  const staff = (SHIPPER_STAFF_ROLES.includes((session.staffRole || "director") as ShipperStaffRole)
    ? session.staffRole || "director"
    : "director") as ShipperStaffRole;
  if (permissionId === "orders.create" && staff === "accountant" && session.canCreateOrders === true) {
    return true;
  }
  const row = SHIPPER_PERMISSION_MATRIX.find((item) => item.id === permissionId);
  if (!row) return false;
  return Boolean(row[staff]);
}

export function canManageShipperAccess(session: {
  role: string;
  staffRole?: string | null;
  permissionOverrides?: Record<string, boolean> | null;
}) {
  if (session.role === "admin" || session.role === "dispatcher") return true;
  return hasShipperPermission(session, "access.manage");
}

export function assertCanManageShipperAccess(session: SessionUser) {
  if (!canManageShipperAccess(session)) {
    throw new DomainError("Недостаточно прав для управления сотрудниками и API", 403, "NO_ACCESS_MANAGE");
  }
}

export function canCreateShipperOrders(session: {
  role: string;
  staffRole?: string | null;
  canCreateOrders?: boolean | null;
  permissionOverrides?: Record<string, boolean> | null;
}) {
  if (session.role === "dispatcher" || session.role === "admin" || session.role === "shipping_line") return true;
  if (session.role !== "shipper") return false;
  if (!hasShipperPermission(session, "orders.create")) return false;
  return session.canCreateOrders !== false;
}

export function shipperCreatedByFilter(session: {
  role: string;
  id: string;
  ownOrdersOnly?: boolean | null;
}): Prisma.OrderWhereInput {
  if (session.role === "shipper" && session.ownOrdersOnly) {
    return { createdByUserId: session.id };
  }
  return {};
}

export function assertShipperCanViewOrder(
  session: { role: string; id: string; ownOrdersOnly?: boolean | null },
  order: { createdByUserId?: string | null }
) {
  if (session.role !== "shipper" || !session.ownOrdersOnly) return;
  if (order.createdByUserId !== session.id) {
    throw new DomainError("Доступны только свои заявки", 403, "OWN_ORDERS_ONLY");
  }
}

export function assertCanCreateShipperOrders(session: SessionUser) {
  if (!canCreateShipperOrders(session)) {
    throw new DomainError(
      "Бухгалтер не создаёт заявки без явного разрешения. Попросите директора или администратора выдать право.",
      403,
      "NO_ORDER_CREATE"
    );
  }
}
