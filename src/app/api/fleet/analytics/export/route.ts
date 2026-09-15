import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { buildFleetSummary } from "@/lib/fleet-summary-service";
import { buildFleetSummaryXlsx } from "@/lib/fleet-summary-xlsx";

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
    const xlsx = await buildFleetSummaryXlsx(data);
    const stamp = `${data.period.from}_${data.period.to}`;
    return new NextResponse(new Uint8Array(xlsx), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="svodka-ts-${stamp}.xlsx"`,
      },
    });
  } catch (error) {
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) {
      return apiError(error.message === "UNAUTHORIZED" ? "Не авторизован" : "Доступ запрещён", error.message === "UNAUTHORIZED" ? 401 : 403);
    }
    return handleApiError(error);
  }
}
