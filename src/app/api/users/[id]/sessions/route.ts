import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertCanManageSecurity } from "@/lib/internal-access";
import { revokeAllUserSessions, revokeSession } from "@/lib/user-sessions";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin"]);
    assertCanManageSecurity(session);
    const { id } = await params;
    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, fullName: true, email: true, totpEnabled: true, companyId: true },
    });
    if (!user) return apiError("Пользователь не найден", 404);
    const sessions = await prisma.userSession.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        userAgent: true,
        ip: true,
        createdAt: true,
        lastSeenAt: true,
        expiresAt: true,
        revokedAt: true,
      },
    });
    return apiSuccess({ user, sessions });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin"]);
    assertCanManageSecurity(session);
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) return apiError("Пользователь не найден", 404);

    if (body.sessionId) {
      await revokeSession({
        sessionId: String(body.sessionId),
        actorUserId: session.id,
        companyId: target.companyId,
      });
      return apiSuccess({ revoked: true });
    }

    await revokeAllUserSessions({
      userId: id,
      actorUserId: session.id,
      companyId: target.companyId,
    });
    return apiSuccess({ revokedAll: true });
  } catch (error) {
    return handleApiError(error);
  }
}
