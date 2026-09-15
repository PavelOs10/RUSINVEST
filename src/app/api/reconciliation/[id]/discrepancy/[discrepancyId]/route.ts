import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertActAccess, loadAct, requireReconciliationAccess, resolveDiscrepancy, takeDiscrepancy } from "@/lib/reconciliation-service";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; discrepancyId: string }> }
) {
  try {
    const session = await requireSession(["admin", "dispatcher"] as UserRole[]);
    await requireReconciliationAccess(session, "manage");
    const { id, discrepancyId } = await params;
    const act = await loadAct(id);
    if (!act) return apiError("Акт не найден", 404);
    await assertActAccess(session, act);
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "");
    if (action === "take") {
      return apiSuccess({ act: await takeDiscrepancy({ actId: id, discrepancyId, session }) });
    }
    if (action === "resolve" || action === "reject") {
      return apiSuccess({
        act: await resolveDiscrepancy({
          actId: id,
          discrepancyId,
          session,
          note: body.note ? String(body.note) : undefined,
          reject: action === "reject",
        }),
      });
    }
    return apiError("Неизвестное действие");
  } catch (error) {
    return handleApiError(error);
  }
}
