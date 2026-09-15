import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { getFinancePermission, writePlatformActionLog } from "@/lib/nominal-account";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const perms = await getFinancePermission(session.id);
    if (!perms.canManageFinance) return apiError("Недостаточно прав", 403);
    const { id } = await params;
    const existing = await prisma.bankSettlementAccount.findFirst({
      where: { id, bankAccount: { companyId: session.companyId } },
    });
    if (!existing) return apiError("Счёт не найден", 404);

    const body = await request.json();
    const data: Record<string, unknown> = {};
    const fields = ["label", "companyName", "bankName", "bik", "accountNumber", "correspondentAccount", "inn"] as const;
    const changed: string[] = [];
    for (const field of fields) {
      if (body[field] !== undefined) {
        const value = String(body[field] ?? "").trim();
        data[field] = field === "correspondentAccount" || field === "inn" ? value || null : value;
        if (String(existing[field] ?? "") !== value) changed.push(field);
      }
    }
    if (body.isDefault === true) {
      await prisma.bankSettlementAccount.updateMany({
        where: { bankAccountId: existing.bankAccountId },
        data: { isDefault: false },
      });
      data.isDefault = true;
      changed.push("isDefault");
    }

    const updated = await prisma.bankSettlementAccount.update({ where: { id }, data });

    if (changed.length) {
      await writePlatformActionLog(prisma, {
        companyId: session.companyId,
        userId: session.id,
        action: "settlement_account_updated",
        entityType: "bank_account",
        entityId: id,
        summary: `Изменены реквизиты расчётного счёта ${updated.accountNumber}`,
        payload: { changed },
      });
    }

    return apiSuccess({ settlementAccount: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
