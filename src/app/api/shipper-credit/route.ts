import { NextRequest } from "next/server";
import { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertCanViewShipperCredit, getCreditSnapshot } from "@/lib/credit-limit-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "dispatcher", "shipper"] as UserRole[]);
    const companyId =
      session.role === "shipper"
        ? session.companyId
        : new URL(request.url).searchParams.get("companyId");
    if (!companyId) return apiError("Укажите компанию заказчика", 400);
    await assertCanViewShipperCredit(session, companyId);
    const snapshot = await getCreditSnapshot(companyId);
    if (session.role === "shipper") {
      const { policy: _policy, ...rest } = snapshot;
      return apiSuccess(rest);
    }
    return apiSuccess(snapshot);
  } catch (error) {
    return handleApiError(error);
  }
}
