import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { writePlatformActionLog } from "@/lib/nominal-account";

/** Повторная активация без дубля компании/пользователя. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin"]);
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const operational = body.operational === true;

    const company = await prisma.company.findUnique({ where: { id } });
    if (!company) return apiError("Компания не найдена", 404);
    if (company.status === "active" && operational) {
      return apiError("Компания уже активна", 400);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const next = await tx.company.update({
        where: { id },
        data: operational
          ? {
              status: "active",
              rejectionReason: null,
              profileFillAllowed: false,
              dataRequestNote: null,
              approvedAt: new Date(),
              approvedByUserId: session.id,
              accessState: company.accessState === "emergency_blocked" ? "emergency_blocked" : "operational",
              accessReason: company.accessState === "emergency_blocked" ? company.accessReason : null,
            }
          : {
              status: "pending_approval",
              rejectionReason: null,
              profileFillAllowed: true,
              accessState: "restricted_new_ops",
              accessReason: "Повторная активация: заполнение профиля до проверки",
            },
      });
      await tx.user.updateMany({
        where: { companyId: id, status: { in: ["pending_approval", "blocked"] } },
        data: { status: "active" },
      });
      await writePlatformActionLog(tx, {
        companyId: id,
        userId: session.id,
        action: "company_reactivate",
        entityType: "company",
        entityId: id,
        summary: operational
          ? `Повторная активация «${company.companyName}» с операционным допуском`
          : `Повторная активация «${company.companyName}» только для профиля`,
      });
      return next;
    });

    return apiSuccess(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
