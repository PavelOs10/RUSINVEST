import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { getFinancePermission, writePlatformActionLog } from "@/lib/nominal-account";

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const perms = await getFinancePermission(session.id);
    if (!perms.canManageFinance) return apiError("Недостаточно прав для изменения доступа", 403);

    const body = await request.json();
    const userId = String(body.userId || "");
    const target = await prisma.user.findFirst({
      where: { id: userId, companyId: session.companyId },
    });
    if (!target) return apiError("Пользователь не найден", 404);
    if (target.id === session.id && body.canManageFinance === false) {
      return apiError("Нельзя снять себе право управления финансами");
    }

    const data: { canViewFinance?: boolean; canManageFinance?: boolean } = {};
    if (typeof body.canViewFinance === "boolean") data.canViewFinance = body.canViewFinance;
    if (typeof body.canManageFinance === "boolean") {
      data.canManageFinance = body.canManageFinance;
      if (body.canManageFinance) data.canViewFinance = true;
    }
    if (data.canViewFinance === false) data.canManageFinance = false;

    const updated = await prisma.user.update({
      where: { id: userId },
      data,
      select: { id: true, fullName: true, canViewFinance: true, canManageFinance: true },
    });

    await writePlatformActionLog(prisma, {
      companyId: session.companyId,
      userId: session.id,
      action: "finance_access_updated",
      entityType: "bank_user",
      entityId: userId,
      summary: `Изменён финансовый доступ: ${updated.fullName}`,
      payload: data,
    });

    return apiSuccess({ user: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
