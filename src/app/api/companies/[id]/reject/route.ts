import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";

/**
 * Отклонение заявки на самостоятельную регистрацию администратором.
 * Компания и связанные пользователи не смогут войти в систему до повторного обращения.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin"]);
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const reason = body.reason ? String(body.reason).trim().slice(0, 500) : null;

    const company = await prisma.company.findUnique({ where: { id } });
    if (!company) return apiError("Компания не найдена", 404);

    const updated = await prisma.company.update({
      where: { id },
      data: {
        status: "rejected",
        rejectionReason: reason,
        approvedAt: new Date(),
        approvedByUserId: session.id,
      },
    });

    return apiSuccess(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
