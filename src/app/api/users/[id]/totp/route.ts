import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertCanManageSecurity } from "@/lib/internal-access";
import { revokeAllUserSessions } from "@/lib/user-sessions";
import { writePlatformActionLog } from "@/lib/nominal-account";

/** Сброс 2FA администратором безопасности. Secret повторно не показывается. */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin"]);
    assertCanManageSecurity(session);
    const { id } = await params;
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return apiError("Пользователь не найден", 404);

    await prisma.user.update({
      where: { id },
      data: { totpSecret: null, totpEnabled: false, totpEnabledAt: null },
    });
    await revokeAllUserSessions({
      userId: id,
      actorUserId: session.id,
      companyId: target.companyId,
    });
    await writePlatformActionLog(prisma, {
      companyId: target.companyId,
      userId: session.id,
      action: "totp_reset",
      entityType: "user",
      entityId: id,
      summary: `Сброшена 2FA пользователя ${target.email}`,
    });
    return apiSuccess({ totpEnabled: false });
  } catch (error) {
    return handleApiError(error);
  }
}
