import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { getFinancePermission } from "@/lib/nominal-account";
import { resolveNominalDocumentPath } from "@/lib/nominal-account-files";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const perms = await getFinancePermission(session.id);
    if (!perms.canViewFinance) return apiError("Нет доступа к финансовым данным", 403);
    const { id } = await params;
    const tx = await prisma.bankTransaction.findFirst({
      where: { id, account: { companyId: session.companyId } },
    });
    if (!tx?.documentPath) return apiError("Документ не найден", 404);
    const abs = resolveNominalDocumentPath(tx.documentPath);
    let buf: Buffer;
    try {
      buf = await readFile(abs);
    } catch {
      return apiError("Документ не найден", 404);
    }
    const name = encodeURIComponent(tx.documentName || `${tx.operationNumber}.pdf`);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename*=UTF-8''${name}`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
