import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { buildFleetVehicleDetail } from "@/lib/fleet-summary-service";

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner"]);
    const { id } = await ctx.params;
    const { searchParams } = new URL(request.url);
    const data = await buildFleetVehicleDetail(session.companyId, id, {
      period: searchParams.get("period"),
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      kind: searchParams.get("kind"),
      make: searchParams.get("make"),
      q: searchParams.get("q"),
      group: searchParams.get("group"),
    });
    if (!data) return apiError("ТС не найдено", 404);
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}
