import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { updateCreditPolicy } from "@/lib/credit-limit-service";

export async function PUT(request: NextRequest) {
  try {
    const session = await requireSession(["admin"]);
    const body = await request.json();
    const raw = body.dispatcherMaxApproveAmount;
    const dispatcherMaxApproveAmount =
      raw === null || raw === "" || raw === undefined ? null : Number(raw);
    const policy = await updateCreditPolicy({ session, dispatcherMaxApproveAmount });
    return apiSuccess(policy);
  } catch (error) {
    return handleApiError(error);
  }
}
