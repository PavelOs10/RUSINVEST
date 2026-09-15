import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { createWithdrawal, getFinancePermission, serializeTransaction } from "@/lib/nominal-account";
import { ledgerStatusLabel, ledgerTypeLabel } from "@/lib/nominal-account-types";
import { createNominalReceiptPdf } from "@/lib/nominal-account-files";
import prisma from "@/lib/prisma";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const perms = await getFinancePermission(session.id);
    if (!perms.canViewFinance) return apiError("Нет доступа к финансовым данным", 403);
    if (!perms.canManageFinance) return apiError("Недостаточно прав для вывода средств", 403);

    const body = await request.json();
    const tx = await createWithdrawal({
      companyId: session.companyId,
      userId: session.id,
      amount: Number(body.amount),
      settlementAccountId: body.settlementAccountId || null,
    });

    try {
      const company = await prisma.company.findUnique({ where: { id: session.companyId } });
      const file = await createNominalReceiptPdf({
        operationNumber: tx.operationNumber,
        typeLabel: ledgerTypeLabel(tx.type),
        amount: Math.abs(Number(tx.amount)),
        occurredAt: tx.occurredAt,
        counterparty: tx.counterparty,
        purpose: tx.purpose,
        statusLabel: ledgerStatusLabel(tx.status, tx.type),
        companyName: company?.companyName || "",
      });
      const updated = await prisma.bankTransaction.update({
        where: { id: tx.id },
        data: { documentPath: file.filePath, documentName: file.fileName },
      });
      return apiSuccess({ transaction: serializeTransaction(updated) }, 201);
    } catch {
      return apiSuccess({ transaction: serializeTransaction(tx) }, 201);
    }
  } catch (error) {
    return handleApiError(error);
  }
}
