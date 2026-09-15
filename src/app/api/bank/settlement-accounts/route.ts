import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { getFinancePermission, getOrCreateNominalAccount, writePlatformActionLog } from "@/lib/nominal-account";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const perms = await getFinancePermission(session.id);
    if (!perms.canManageFinance) return apiError("Недостаточно прав", 403);
    const account = await getOrCreateNominalAccount(session.companyId);
    const body = await request.json();
    const accountNumber = String(body.accountNumber || "").replace(/\s/g, "");
    const bik = String(body.bik || "").replace(/\s/g, "");
    if (!accountNumber || accountNumber.length < 8) return apiError("Укажите расчётный счёт");
    if (!bik) return apiError("Укажите БИК");

    if (body.isDefault) {
      await prisma.bankSettlementAccount.updateMany({
        where: { bankAccountId: account.id },
        data: { isDefault: false },
      });
    }

    const created = await prisma.bankSettlementAccount.create({
      data: {
        bankAccountId: account.id,
        label: String(body.label || body.companyName || "Расчётный счёт").trim(),
        companyName: String(body.companyName || "").trim() || "Компания",
        bankName: String(body.bankName || "").trim() || "Банк",
        bik,
        accountNumber,
        correspondentAccount: String(body.correspondentAccount || "").trim() || null,
        inn: String(body.inn || "").trim() || null,
        isDefault: Boolean(body.isDefault) || account.settlementAccounts.length === 0,
      },
    });

    await writePlatformActionLog(prisma, {
      companyId: session.companyId,
      userId: session.id,
      action: "settlement_account_created",
      entityType: "bank_account",
      entityId: created.id,
      summary: `Добавлен расчётный счёт ${accountNumber}`,
    });

    return apiSuccess({ settlementAccount: created }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
