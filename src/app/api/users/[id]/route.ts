import { NextRequest } from "next/server";
import { UserRole, UserStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession, hashPassword } from "@/lib/auth";
import { apiSuccess, handleApiError, apiError } from "@/lib/api-helpers";
import { canManageRole, companyTypesForRole, isCompanySelfServiceRole, resolveStaffRole } from "@/lib/user-management";
import { removeDriverRecord, syncDriverRecord, userSelect } from "@/lib/user-service";
import { assertCanManageShipperAccess, parsePermissionOverrides } from "@/lib/shipper-access";
import { assertNotLastExternalAdmin } from "@/lib/last-company-admin";
import { revokeAllUserSessions } from "@/lib/user-sessions";
import { writePlatformActionLog } from "@/lib/nominal-account";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin", "dispatcher", "shipper", "carrier_owner"]);
    if (session.role === "shipper") assertCanManageShipperAccess(session);
    const { id } = await params;
    const body = await request.json();

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return apiError("Пользователь не найден", 404);

    // P1: заказчик/перевозчик редактирует только сотрудников своей же компании.
    if (isCompanySelfServiceRole(session.role) && target.companyId !== session.companyId) {
      return apiError("Недостаточно прав для редактирования этого пользователя", 403);
    }

    if (!canManageRole(session.role, target.role)) {
      return apiError("Недостаточно прав для редактирования этого пользователя", 403);
    }

    if (session.role === "dispatcher" && (body.status || body.password || body.mustChangePassword !== undefined)) {
      return apiError("Блокировка, пароль и сессии — зона администратора безопасности", 403);
    }
    if (body.status && session.role !== "admin") {
      return apiError("Статус учётной записи изменяет только администратор безопасности", 403);
    }
    if (body.status === "active" && target.status === "pending_approval" && !target.emailVerified) {
      return apiError("Сначала пользователь должен подтвердить email", 409);
    }
    if (
      body.status === "blocked" &&
      target.status === "pending_approval" &&
      String(body.rejectionReason || "").trim().length < 5
    ) {
      return apiError("Укажите причину отклонения запроса доступа", 422);
    }

    if (body.role && body.role !== target.role) {
      if (!canManageRole(session.role, body.role as UserRole)) {
        return apiError("Недостаточно прав для назначения этой роли", 403);
      }
    }

    const nextRole = (body.role as UserRole) || target.role;
    // Компания-заказчик/перевозчик не может перенести сотрудника в другую компанию.
    const nextCompanyId = isCompanySelfServiceRole(session.role)
      ? target.companyId
      : body.companyId || target.companyId;

    const company = await prisma.company.findUnique({ where: { id: nextCompanyId } });
    if (!company) return apiError("Компания не найдена", 404);

    const allowedTypes = companyTypesForRole(nextRole);
    if (!allowedTypes.includes(company.companyType)) {
      return apiError("Компания не подходит для выбранной роли", 400);
    }

    if (body.email) {
      const email = String(body.email).toLowerCase().trim();
      const duplicate = await prisma.user.findFirst({
        where: { email, NOT: { id } },
      });
      if (duplicate) return apiError("Пользователь с таким email уже существует", 409);
    }

    const data: Record<string, unknown> = {};
    if (body.fullName) data.fullName = String(body.fullName).trim();
    if (body.phone) data.phone = String(body.phone).trim();
    if (body.email) data.email = String(body.email).toLowerCase().trim();
    if (body.role) data.role = body.role;
    if (body.staffRole !== undefined || body.role) {
      const resolved = resolveStaffRole({
        companyType: company.companyType,
        staffRole: body.staffRole ?? target.staffRole,
        fallbackRole: nextRole,
      });
      data.role = resolved.role;
      data.staffRole = resolved.staffRole;
      data.canManageFinance = resolved.canManageFinance;
      data.canViewFinance = resolved.canViewFinance;
      data.canCreateOrders = resolved.canCreateOrders;
    }
    if (typeof body.canCreateOrders === "boolean" && (session.role === "shipper" || session.role === "admin")) {
      data.canCreateOrders = body.canCreateOrders;
    }
    if (session.role === "shipper" || session.role === "admin") {
      if (typeof body.ownOrdersOnly === "boolean") data.ownOrdersOnly = body.ownOrdersOnly;
      if (body.customRoleLabel !== undefined) {
        data.customRoleLabel = String(body.customRoleLabel || "").trim() || null;
      }
      if (body.department !== undefined) data.department = String(body.department || "").trim() || null;
      if (body.permissionOverrides !== undefined) {
        data.permissionOverrides = parsePermissionOverrides(body.permissionOverrides);
      }
    }
    if (session.role === "admin" && nextRole === "dispatcher" && typeof body.canManageFinance === "boolean") {
      data.canManageFinance = body.canManageFinance;
    }
    if (body.companyId && !isCompanySelfServiceRole(session.role)) data.companyId = body.companyId;
    if (body.status) data.status = body.status as UserStatus;
    if (body.status === "blocked") {
      await assertNotLastExternalAdmin({ userId: id, companyId: target.companyId });
    }
    if (body.password) {
      if (session.role !== "admin" && !isCompanySelfServiceRole(session.role)) {
        return apiError("Недостаточно прав для сброса пароля", 403);
      }
      data.passwordHash = await hashPassword(body.password);
      // 14.1 Сброс пароля админом → форсируем смену при следующем входе.
      data.mustChangePassword = true;
      data.passwordChangedAt = null;
    }
    if (body.mustChangePassword !== undefined) {
      data.mustChangePassword = Boolean(body.mustChangePassword);
    }
    if (session.role === "admin" && typeof body.canOverrideTripResources === "boolean") {
      data.canOverrideTripResources = body.canOverrideTripResources;
    }

    const user = await prisma.user.update({
      where: { id },
      data,
      select: userSelect(),
    });

    if (body.status && body.status !== target.status) {
      if (target.status === "pending_approval") {
        await prisma.companyJoinRequest.updateMany({
          where: { userId: target.id, status: "pending" },
          data: {
            status: body.status === "active" ? "approved" : "rejected",
            reviewedAt: new Date(),
            reviewedByUserId: session.id,
            rejectionReason:
              body.status === "blocked" ? String(body.rejectionReason || "").trim() : null,
          },
        });
      }
      await writePlatformActionLog(prisma, {
        companyId: target.companyId,
        userId: session.id,
        action: body.status === "active" ? "company_join_approved" : "user_status_changed",
        entityType: "user",
        entityId: target.id,
        summary: `${session.fullName} изменил статус пользователя ${target.email}: ${target.status} → ${body.status}`,
        payload: { previousStatus: target.status, nextStatus: body.status },
      });
    }

    if (body.status === "blocked" || body.password) {
      await revokeAllUserSessions({
        userId: id,
        actorUserId: session.id,
        companyId: target.companyId,
      });
    }

    if (target.role === "driver_light") {
      const phoneChanged = body.phone && body.phone !== target.phone;
      const companyChanged = body.companyId && body.companyId !== target.companyId;
      const roleChanged = body.role && body.role !== target.role;

      if (phoneChanged || companyChanged || roleChanged) {
        try {
          await removeDriverRecord(target.companyId, target.phone);
        } catch {
        }
      }
    }

    if (target.role === "driver_light" && nextRole !== "driver_light") {
      try {
        await removeDriverRecord(target.companyId, target.phone);
      } catch (error) {
        return apiError(
          error instanceof Error ? error.message : "Невозможно сменить роль водителя",
          409
        );
      }
    }

    if (nextRole === "driver_light") {
      await syncDriverRecord(user);
    }

    return apiSuccess(user);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin", "dispatcher", "shipper", "carrier_owner"]);
    if (session.role === "shipper") assertCanManageShipperAccess(session);
    const { id } = await params;

    if (session.id === id) {
      return apiError("Нельзя удалить собственную учётную запись", 400);
    }

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return apiError("Пользователь не найден", 404);

    if (isCompanySelfServiceRole(session.role) && target.companyId !== session.companyId) {
      return apiError("Недостаточно прав для удаления этого пользователя", 403);
    }

    if (!canManageRole(session.role, target.role)) {
      return apiError("Недостаточно прав для удаления этого пользователя", 403);
    }

    if (session.role === "dispatcher") {
      return apiError("Удаление учётки — зона администратора", 403);
    }

    await assertNotLastExternalAdmin({ userId: id, companyId: target.companyId });

    const [ordersCount, tripsCount, documentsCount] = await Promise.all([
      prisma.order.count({ where: { createdByUserId: id } }),
      prisma.trip.count({ where: { dispatcherId: id } }),
      prisma.document.count({ where: { uploadedByUserId: id } }),
    ]);

    if (ordersCount > 0 || tripsCount > 0 || documentsCount > 0) {
      return apiError(
        "Невозможно удалить: у пользователя есть связанные заявки, рейсы или документы. Заблокируйте учётную запись.",
        409
      );
    }

    if (target.role === "driver_light") {
      try {
        await removeDriverRecord(target.companyId, target.phone);
      } catch (error) {
        return apiError(
          error instanceof Error ? error.message : "Невозможно удалить водителя",
          409
        );
      }
    }

    await prisma.user.delete({ where: { id } });

    return apiSuccess({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
