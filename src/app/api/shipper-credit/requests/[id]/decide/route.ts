import { NextRequest } from "next/server";
import { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decideLimitChangeRequest } from "@/lib/credit-limit-service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["admin", "dispatcher"] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    if (typeof body.approve !== "boolean") return apiError("Укажите решение", 400);
    const updated = await decideLimitChangeRequest({
      session,
      requestId: id,
      approve: body.approve,
      decisionReason: body.decisionReason == null ? null : String(body.decisionReason),
    });
    return apiSuccess({ id: updated?.id, status: updated?.status });
  } catch (error) {
    return handleApiError(error);
  }
}
