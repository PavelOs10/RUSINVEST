import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { getFinancePermission, serializeTransaction } from "@/lib/nominal-account";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const perms = await getFinancePermission(session.id);
    if (!perms.canViewFinance) return apiError("Нет доступа к финансовым данным", 403);
    const { id } = await params;
    const tx = await prisma.bankTransaction.findFirst({
      where: { id, account: { companyId: session.companyId } },
    });
    if (!tx) return apiError("Операция не найдена", 404);
    return apiSuccess({ transaction: serializeTransaction(tx) });
  } catch (error) {
    return handleApiError(error);
  }
}
