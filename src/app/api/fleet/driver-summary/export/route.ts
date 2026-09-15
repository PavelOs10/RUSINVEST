import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { buildDriverSummary } from "@/lib/driver-summary-service";
import { buildDriverSummaryXlsx } from "@/lib/driver-summary-xlsx";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner"]);
    const { searchParams } = new URL(request.url);
    const data = await buildDriverSummary(session.companyId, {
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
    });
    const xlsx = await buildDriverSummaryXlsx(data);
    const stamp = `${data.period.from}_${data.period.to}`;
    return new NextResponse(new Uint8Array(xlsx), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="svodka-voditeli-${stamp}.xlsx"`,
      },
    });
  } catch (error) {
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) {
      return apiError(error.message === "UNAUTHORIZED" ? "Не авторизован" : "Доступ запрещён", error.message === "UNAUTHORIZED" ? 401 : 403);
    }
    return handleApiError(error);
  }
}
