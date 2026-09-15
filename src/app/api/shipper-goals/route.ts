import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { getShipperGoals } from "@/lib/shipper-goals";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["shipper"]);
    const period = request.nextUrl.searchParams.get("period");
    const key = period === "quarter" || period === "year" ? period : "month";
    const data = await getShipperGoals(session.companyId, key);
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}
