import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { buildDriverSummaryDetail } from "@/lib/driver-summary-service";

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner"]);
    const { id } = await ctx.params;
    const { searchParams } = new URL(request.url);
    const data = await buildDriverSummaryDetail(session.companyId, id, {
      period: searchParams.get("period") || "7d",
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      vehicleId: searchParams.get("vehicleId"),
      group: searchParams.get("group"),
      tripType: searchParams.get("tripType"),
    });
    if (!data) return apiError("Водитель не найден", 404);
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}
