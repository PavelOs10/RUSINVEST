import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

/**
 * Правка 13.1 — отметить одно уведомление прочитанным.
 */
export async function PATCH(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await params;

    const target = await prisma.notification.findFirst({
      where: {
        id,
        OR: [
          { userId: session.id },
          { role: session.role },
          { companyId: session.companyId },
        ],
      },
      select: { id: true },
    });
    if (!target) return apiError("Уведомление не найдено", 404);

    await prisma.notification.update({
      where: { id: target.id },
      data: { isRead: true },
    });

    return apiSuccess({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
