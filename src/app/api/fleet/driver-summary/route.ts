import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { buildDriverSummary } from "@/lib/driver-summary-service";

function readFilters(searchParams: URLSearchParams) {
  return {
    period: searchParams.get("period") || "7d",
    from: searchParams.get("from"),
    to: searchParams.get("to"),
    driverId: searchParams.get("driverId"),
    vehicleId: searchParams.get("vehicleId"),
    group: searchParams.get("group"),
    status: searchParams.get("status"),
    tripType: searchParams.get("tripType"),
    hasViolations: searchParams.get("hasViolations"),
    hasAccident: searchParams.get("hasAccident"),
    hasFuelDeviation: searchParams.get("hasFuelDeviation"),
    q: searchParams.get("q"),
  };
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner"]);
    const { searchParams } = new URL(request.url);
    const data = await buildDriverSummary(session.companyId, readFilters(searchParams));
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}
