import { NextRequest } from "next/server";
import { UserStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { canManageRole, isCompanySelfServiceRole } from "@/lib/user-management";
import { assertCanManageShipperAccess } from "@/lib/shipper-access";
import { assertNotLastExternalAdmin } from "@/lib/last-company-admin";
import { revokeAllUserSessions } from "@/lib/user-sessions";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "dispatcher", "shipper", "carrier_owner"]);
    if (session.role === "shipper") assertCanManageShipperAccess(session);
    const body = await request.json();
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
    const action = String(body.action || "");
    if (!ids.length) return apiError("Выберите сотрудников", 400);
    if (action !== "block" && action !== "unblock") {
      return apiError("Допустимы только блокировка и разблокировка", 400);
    }
    if (session.role === "dispatcher") {
      return apiError("Блокировка учёток — зона администратора безопасности", 403);
    }

    const users = await prisma.user.findMany({ where: { id: { in: ids } } });
    const allowed = users.filter((user) => {
      if (user.id === session.id) return false;
      if (isCompanySelfServiceRole(session.role) && user.companyId !== session.companyId) return false;
      return canManageRole(session.role, user.role);
    });
    if (!allowed.length) return apiError("Нет доступных записей для этого действия", 403);

    const status: UserStatus = action === "block" ? "blocked" : "active";
    if (action === "block") {
      for (const user of allowed) {
        await assertNotLastExternalAdmin({ userId: user.id, companyId: user.companyId });
      }
    }
    await prisma.user.updateMany({
      where: { id: { in: allowed.map((u) => u.id) } },
      data: { status },
    });
    if (action === "block") {
      for (const user of allowed) {
        await revokeAllUserSessions({
          userId: user.id,
          actorUserId: session.id,
          companyId: user.companyId,
        });
      }
    }

    return apiSuccess({ updated: allowed.length, status });
  } catch (error) {
    return handleApiError(error);
  }
}
