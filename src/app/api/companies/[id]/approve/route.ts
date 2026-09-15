import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";

/**
 * Одобрение самостоятельно зарегистрированной компании администратором.
 * Открывает компании и её пользователям доступ к работе на платформе.
 */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin"]);
    const { id } = await params;

    const company = await prisma.company.findUnique({ where: { id } });
    if (!company) return apiError("Компания не найдена", 404);
    if (company.status === "active") {
      return apiError("Компания уже одобрена", 400);
    }

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.company.update({
        where: { id },
        data: {
          status: "active",
          approvedAt: new Date(),
          approvedByUserId: session.id,
          rejectionReason: null,
          profileFillAllowed: false,
          dataRequestNote: null,
          dataRequestedAt: null,
          accessState: company.accessState === "emergency_blocked" ? "emergency_blocked" : "operational",
          accessReason: company.accessState === "emergency_blocked" ? company.accessReason : null,
        },
      });

      await tx.user.updateMany({
        where: { companyId: id, status: "pending_approval" },
        data: { status: "active" },
      });

      return updated;
    });

    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
