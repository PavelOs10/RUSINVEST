import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

function notificationScope(session: { id: string; role: string; companyId: string }) {
  return {
    OR: [
      { userId: session.id },
      { role: session.role },
      { companyId: session.companyId },
    ],
  };
}

function linkPathname(link: string | null | undefined): string | null {
  if (!link) return null;
  try {
    if (link.startsWith("http")) return new URL(link).pathname;
    return link.split("?")[0] || null;
  } catch {
    return link.split("?")[0] || null;
  }
}

/** Непрочитанные уведомления с ссылками — для счётчиков бокового меню. */
export async function GET() {
  try {
    const session = await requireSession();
    const unread = await prisma.notification.findMany({
      where: { ...notificationScope(session), isRead: false, link: { not: null } },
      select: { id: true, link: true },
      take: 200,
      orderBy: { createdAt: "desc" },
    });

    const links = unread.map((n) => n.link).filter((l): l is string => Boolean(l));
    return apiSuccess({ links, total: links.length });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Отметить прочитанными уведомления для текущего пути меню. */
export async function PATCH(request: NextRequest) {
  try {
    const session = await requireSession();
    const body = (await request.json().catch(() => ({}))) as { path?: string };
    const path = body.path?.split("?")[0]?.trim();
    if (!path) return apiError("Укажите path");

    const unread = await prisma.notification.findMany({
      where: { ...notificationScope(session), isRead: false, link: { not: null } },
      select: { id: true, link: true },
      take: 200,
    });

    const ids = unread.filter((n) => linkPathname(n.link) === path).map((n) => n.id);

    if (ids.length) {
      await prisma.notification.updateMany({
        where: { id: { in: ids } },
        data: { isRead: true },
      });
    }

    return apiSuccess({ ok: true, marked: ids.length });
  } catch (error) {
    return handleApiError(error);
  }
}
