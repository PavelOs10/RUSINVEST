import { NextRequest } from "next/server";
import { CompanyStaffRole, Prisma, UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession, hashPassword } from "@/lib/auth";
import { apiSuccess, handleApiError, apiError } from "@/lib/api-helpers";
import { canManageRole, COMPANY_STAFF_ROLES, companyTypesForRole, getManageableRoles, isCompanySelfServiceRole, resolveStaffRole } from "@/lib/user-management";
import { syncDriverRecord, userSelect } from "@/lib/user-service";
import { assertCanManageShipperAccess, parsePermissionOverrides } from "@/lib/shipper-access";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "dispatcher", "shipper", "carrier_owner"]);
    if (session.role === "shipper") assertCanManageShipperAccess(session);
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim();
    const role = searchParams.get("role") as UserRole | null;
    const staffRole = searchParams.get("staffRole")?.trim() || "";

    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const pageSize = Math.min(100, Math.max(10, Number(searchParams.get("pageSize") || 20)));

    const where: Prisma.UserWhereInput = {};

    if (session.role === "dispatcher") {
      where.role = { in: ["shipper", "carrier_owner", "driver_light"] };
    }

    // P1: заказчик/перевозчик видит и управляет только сотрудниками своей компании.
    if (isCompanySelfServiceRole(session.role)) {
      where.companyId = session.companyId;
      where.role = { in: getManageableRoles(session.role) };
    }

    if (role && canManageRole(session.role, role)) {
      where.role = role;
    }

    if (
      staffRole &&
      isCompanySelfServiceRole(session.role) &&
      COMPANY_STAFF_ROLES.includes(staffRole as CompanyStaffRole)
    ) {
      where.staffRole = staffRole as CompanyStaffRole;
    }

    if (q) {
      where.OR = [
        { fullName: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
        { company: { companyName: { contains: q, mode: "insensitive" } } },
      ];
    }

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: userSelect(),
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.user.count({ where }),
    ]);

    return apiSuccess({ items: users, total, page, pageSize });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "dispatcher", "shipper", "carrier_owner"]);
    if (session.role === "shipper") assertCanManageShipperAccess(session);
    const body = await request.json();

    const role = body.role as UserRole;
    if (!canManageRole(session.role, role)) {
      return apiError("Недостаточно прав для создания пользователя с этой ролью", 403);
    }

    // P1: сотрудник компании-заказчика/перевозчика может завести логин только в своей компании —
    // переданный companyId игнорируется, чтобы нельзя было создать пользователя в чужой компании.
    const companyId = isCompanySelfServiceRole(session.role) ? session.companyId : body.companyId;

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) return apiError("Компания не найдена", 404);

    const allowedTypes = companyTypesForRole(role);
    if (!allowedTypes.includes(company.companyType)) {
      return apiError("Компания не подходит для выбранной роли", 400);
    }

    const email = String(body.email).toLowerCase().trim();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return apiError("Пользователь с таким email уже существует", 409);

    if (body.personalDataConsent !== true && body.personalDataConsent !== "true") {
      return apiError("Необходимо подтвердить согласие на обработку персональных данных", 400);
    }

    const resolved = resolveStaffRole({
      companyType: company.companyType,
      staffRole: body.staffRole,
      fallbackRole: role,
    });
    if (!canManageRole(session.role, resolved.role)) {
      return apiError("Недостаточно прав для создания пользователя с этой ролью", 403);
    }

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(body.password || "demo123"),
        fullName: String(body.fullName).trim(),
        phone: String(body.phone).trim(),
        role: resolved.role,
        staffRole: resolved.staffRole || undefined,
        canManageFinance: resolved.canManageFinance,
        canViewFinance: resolved.canViewFinance,
        canCreateOrders: resolved.canCreateOrders,
        canOverrideTripResources:
          session.role === "admin" && resolved.role === "admin"
            ? true
            : session.role === "admin" && typeof body.canOverrideTripResources === "boolean"
              ? Boolean(body.canOverrideTripResources)
              : false,
        companyId,
        status: isCompanySelfServiceRole(session.role) ? "active" : body.status || "active",
        ...(session.role === "shipper" || session.role === "admin"
          ? {
              ownOrdersOnly: Boolean(body.ownOrdersOnly),
              customRoleLabel: body.customRoleLabel ? String(body.customRoleLabel).trim() : null,
              department: body.department ? String(body.department).trim() : null,
              permissionOverrides: parsePermissionOverrides(body.permissionOverrides) ?? undefined,
            }
          : {}),
        ...(session.role === "admin" && resolved.role === "dispatcher"
          ? { canManageFinance: body.canManageFinance === true }
          : {}),
      },
      select: userSelect(),
    });

    await syncDriverRecord(user);

    return apiSuccess(user, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
