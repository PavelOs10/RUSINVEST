import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertActAccess, loadAct, markAgreed, requireReconciliationAccess } from "@/lib/reconciliation-service";

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher", "shipper"] as UserRole[]);
    await requireReconciliationAccess(session, "manage");
    const { id } = await params;
    const act = await loadAct(id);
    if (!act) return apiError("Акт не найден", 404);
    await assertActAccess(session, act);
    const updated = await markAgreed(id, session);
    return apiSuccess({ act: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
