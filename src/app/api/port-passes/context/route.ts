import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { PORT_PASS_READ_ROLES } from "@/lib/port-pass-options";
import { loadWizardContext, tripPassHint } from "@/lib/port-pass-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession([...PORT_PASS_READ_ROLES] as UserRole[]);
    const sp = new URL(request.url).searchParams;
    const tripId = sp.get("tripId");
    if (sp.get("hint") === "1" && tripId) {
      const hint = await tripPassHint(session, tripId);
      return apiSuccess({ hint });
    }
    const ctx = await loadWizardContext(session, {
      vehicleId: sp.get("vehicleId"),
      driverId: sp.get("driverId"),
      trailerId: sp.get("trailerId"),
      tripId,
      passType: sp.get("passType"),
      objectType: sp.get("objectType"),
      portObject: sp.get("portObject"),
    });
    return apiSuccess(ctx);
  } catch (error) {
    return handleApiError(error);
  }
}
