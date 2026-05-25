import { NextRequest } from "next/server";
import { UserRole, UserStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession, hashPassword } from "@/lib/auth";
import { apiSuccess, handleApiError, apiError } from "@/lib/api-helpers";
import { canManageRole, companyTypesForRole } from "@/lib/user-management";
import { removeDriverRecord, syncDriverRecord, userSelect } from "@/lib/user-service";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin", "dispatcher"]);
    const { id } = await params;
    const body = await request.json();

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return apiError("Пользователь не найден", 404);

    if (!canManageRole(session.role, target.role)) {
      return apiError("Недостаточно прав для редактирования этого пользователя", 403);
    }

    if (body.role && body.role !== target.role) {
      if (!canManageRole(session.role, body.role as UserRole)) {
        return apiError("Недостаточно прав для назначения этой роли", 403);
      }
    }

    const nextRole = (body.role as UserRole) || target.role;
    const nextCompanyId = body.companyId || target.companyId;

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
    if (body.companyId) data.companyId = body.companyId;
    if (body.status) data.status = body.status as UserStatus;
    if (body.password) data.passwordHash = await hashPassword(body.password);

    const user = await prisma.user.update({
      where: { id },
      data,
      select: userSelect(),
    });

    if (target.role === "driver_light") {
      const phoneChanged = body.phone && body.phone !== target.phone;
      const companyChanged = body.companyId && body.companyId !== target.companyId;
      const roleChanged = body.role && body.role !== target.role;

      if (phoneChanged || companyChanged || roleChanged) {
        try {
          await removeDriverRecord(target.companyId, target.phone);
        } catch {
          // keep old driver record if active trips exist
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
    const session = await requireSession(["admin", "dispatcher"]);
    const { id } = await params;

    if (session.id === id) {
      return apiError("Нельзя удалить собственную учётную запись", 400);
    }

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return apiError("Пользователь не найден", 404);

    if (!canManageRole(session.role, target.role)) {
      return apiError("Недостаточно прав для удаления этого пользователя", 403);
    }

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
