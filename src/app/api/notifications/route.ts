import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

/**
 * Правка 13.1 — центр уведомлений.
 * Уведомления сессионного пользователя: адресные (userId), broadcast по роли (role),
 * либо по компании (companyId).
 */
export async function GET() {
  try {
    const session = await requireSession();

    const notifications = await prisma.notification.findMany({
      where: {
        OR: [
          { userId: session.id },
          { role: session.role },
          { companyId: session.companyId },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    const unreadCount = notifications.filter((n) => !n.isRead).length;

    return apiSuccess({ notifications, unreadCount });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Отметить уведомления прочитанными.
 * Тело: { id?: string } — конкретное; без id — все доступные пользователю.
 */
export async function PATCH(request: NextRequest) {
  try {
    const session = await requireSession();
    const body = (await request.json().catch(() => ({}))) as { id?: string };

    const scope = {
      OR: [
        { userId: session.id },
        { role: session.role },
        { companyId: session.companyId },
      ],
    };

    if (body.id) {
      const target = await prisma.notification.findFirst({
        where: { id: body.id, ...scope },
        select: { id: true },
      });
      if (!target) return apiError("Уведомление не найдено", 404);
      await prisma.notification.update({
        where: { id: target.id },
        data: { isRead: true },
      });
    } else {
      await prisma.notification.updateMany({
        where: { ...scope, isRead: false },
        data: { isRead: true },
      });
    }

    return apiSuccess({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  return PATCH(request);
}
