import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { writePlatformActionLog } from "@/lib/nominal-account";

/** Запрос дополнительных данных: вход для заполнения профиля без операционного допуска. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin"]);
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const note = String(body.note || "").trim();
    if (!note) return apiError("Укажите, какие данные нужно дополнить", 400);

    const company = await prisma.company.findUnique({ where: { id } });
    if (!company) return apiError("Компания не найдена", 404);
    if (company.status === "active") {
      return apiError("Компания уже одобрена. Для ограничения операций используйте состояние доступа.", 400);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.company.update({
        where: { id },
        data: {
          status: "pending_approval",
          profileFillAllowed: true,
          dataRequestNote: note,
          dataRequestedAt: new Date(),
          accessState: company.accessState === "emergency_blocked" ? "emergency_blocked" : "restricted_new_ops",
          accessReason:
            company.accessState === "emergency_blocked"
              ? company.accessReason
              : "Заполнение профиля до проверки: новые операции закрыты",
        },
      });
      await tx.user.updateMany({
        where: { companyId: id, status: "pending_approval" },
        data: { status: "active" },
      });
      await writePlatformActionLog(tx, {
        companyId: id,
        userId: session.id,
        action: "company_request_data",
        entityType: "company",
        entityId: id,
        summary: `Запрошены данные: ${note.slice(0, 200)}`,
      });
      return next;
    });

    const users = await prisma.user.findMany({ where: { companyId: id }, select: { id: true } });
    for (const user of users) {
      await prisma.notification.create({
        data: {
          userId: user.id,
          type: "company_data_request",
          title: "Нужно дополнить данные компании",
          body: note.slice(0, 300),
          link: company.companyType === "shipper" ? "/shipper/company" : "/carrier/company",
        },
      }).catch(() => undefined);
    }

    return apiSuccess(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
