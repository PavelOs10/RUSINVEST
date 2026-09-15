import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  createAct,
  listActs,
  listContext,
  requireReconciliationAccess,
} from "@/lib/reconciliation-service";

const ROLES = ["carrier_owner", "admin", "dispatcher", "shipper"] as UserRole[];

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(ROLES);
    const perms = await requireReconciliationAccess(session, "view");
    const status = request.nextUrl.searchParams.get("status") || undefined;
    const companyId = perms.isPlatform
      ? request.nextUrl.searchParams.get("companyId") || undefined
      : session.companyId;
    const contextCompanyId = perms.isPlatform ? companyId : session.companyId;
    const [acts, context] = await Promise.all([
      listActs({ companyId, status }),
      contextCompanyId ? listContext(contextCompanyId) : Promise.resolve({ organizations: [], contracts: [], parties: null }),
    ]);
    return apiSuccess({
      acts,
      ...context,
      permissions: {
        canViewFinance: perms.canViewFinance,
        canManageFinance: perms.canManageFinance,
        isPlatform: perms.isPlatform,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(ROLES);
    await requireReconciliationAccess(session, "manage");
    const body = await request.json();
    if (!body.periodFrom || !body.periodTo) return apiError("Укажите период сверки");
    const companyId =
      session.role === "carrier_owner" || session.role === "shipper"
        ? session.companyId
        : body.companyId || session.companyId;
    if ((session.role === "carrier_owner" || session.role === "shipper") && companyId !== session.companyId) {
      throw new Error("FORBIDDEN");
    }
    const act = await createAct({
      session,
      companyId,
      periodFrom: String(body.periodFrom).slice(0, 10),
      periodTo: String(body.periodTo).slice(0, 10),
      contractId: body.contractId === "all" ? null : body.contractId || null,
      forceNewVersion: Boolean(body.forceNewVersion),
    });
    return apiSuccess({ act }, 201);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "DUPLICATE") {
      return apiError("Акт уже сформирован. Открыть существующий или создать новую версию?", 409, {
        code: "DUPLICATE",
        existing: (error as { existing?: unknown }).existing,
      });
    }
    if (error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "NO_FINANCE_RIGHTS") {
      const message = error instanceof Error ? error.message : "Недостаточно финансовых прав";
      return apiError(message, 403);
    }
    return handleApiError(error);
  }
}
