import { NextRequest } from "next/server";
import { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { cancelLimitChangeRequest } from "@/lib/credit-limit-service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["admin", "shipper"] as UserRole[]);
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    if (body.action !== "cancel") return apiError("Неизвестное действие", 400);
    const updated = await cancelLimitChangeRequest({ session, requestId: id });
    return apiSuccess({ id: updated.id, status: updated.status });
  } catch (error) {
    return handleApiError(error);
  }
}
