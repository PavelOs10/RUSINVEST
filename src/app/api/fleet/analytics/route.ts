import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { buildFleetSummary } from "@/lib/fleet-summary-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner"]);
    const { searchParams } = new URL(request.url);
    const data = await buildFleetSummary(session.companyId, {
      period: searchParams.get("period"),
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      kind: searchParams.get("kind"),
      make: searchParams.get("make"),
      vehicleId: searchParams.get("vehicleId"),
      q: searchParams.get("q"),
      group: searchParams.get("group"),
    });
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}
