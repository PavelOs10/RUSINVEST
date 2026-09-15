import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { saveDriverAnalyticsSettings } from "@/lib/driver-summary-service";
import { DRIVER_RATING_DEFAULTS, normalizeRatingWeights } from "@/lib/driver-summary-options";
import prisma from "@/lib/prisma";

export async function GET() {
  try {
    const session = await requireSession(["carrier_owner"]);
    const row = await prisma.driverAnalyticsSettings.findUnique({ where: { companyId: session.companyId } });
    return apiSuccess({
      ...normalizeRatingWeights(row),
      speedLimitKmh: row?.speedLimitKmh || DRIVER_RATING_DEFAULTS.speedLimitKmh,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner"]);
    const body = await request.json();
    const data = await saveDriverAnalyticsSettings(session.companyId, {
      safetyWeight: body.safetyWeight,
      economyWeight: body.economyWeight,
      disciplineWeight: body.disciplineWeight,
      fulfillmentWeight: body.fulfillmentWeight,
      speedLimitKmh: body.speedLimitKmh,
    });
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}
