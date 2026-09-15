import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { reviewRouteChange } from "@/lib/route-change";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["admin", "dispatcher"]);
    const { id } = await params;
    const body = await request.json();
    const decision = body.decision === "rejected" ? "rejected" : body.decision === "approved" ? "approved" : null;
    if (!decision) return apiError("Укажите решение: approved или rejected", 400);
    const updated = await reviewRouteChange({
      session,
      proposalId: id,
      decision,
      comment: body.comment ? String(body.comment) : null,
    });
    return apiSuccess({ proposal: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
