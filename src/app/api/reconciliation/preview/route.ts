import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { buildPreview, requireReconciliationAccess } from "@/lib/reconciliation-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher", "shipper"] as UserRole[]);
    const perms = await requireReconciliationAccess(session, "view");
    const periodFrom = request.nextUrl.searchParams.get("periodFrom");
    const periodTo = request.nextUrl.searchParams.get("periodTo");
    if (!periodFrom || !periodTo) return apiError("Укажите период");
    const companyId =
      session.role === "carrier_owner" || session.role === "shipper"
        ? session.companyId
        : request.nextUrl.searchParams.get("companyId") || session.companyId;
    if (!perms.isPlatform && companyId !== session.companyId) throw new Error("FORBIDDEN");
    const preview = await buildPreview({
      companyId,
      periodFrom,
      periodTo,
      contractId: request.nextUrl.searchParams.get("contractId"),
    });
    return apiSuccess({ preview });
  } catch (error) {
    return handleApiError(error);
  }
}
