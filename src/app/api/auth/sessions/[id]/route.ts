import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { revokeSession } from "@/lib/user-sessions";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await params;
    const existing = await prisma.userSession.findUnique({ where: { id } });
    if (!existing || existing.userId !== session.id) return apiError("Сессия не найдена", 404);
    await revokeSession({
      sessionId: id,
      actorUserId: session.id,
      companyId: session.companyId,
    });
    return apiSuccess({ revoked: true });
  } catch (error) {
    return handleApiError(error);
  }
}
