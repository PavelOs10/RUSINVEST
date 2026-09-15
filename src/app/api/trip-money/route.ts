import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import {
  loadCarrierTripMoneyTrips,
  loadTripMoneyTrip,
  serializeRequest,
  serializeTripRow,
  settlementOf,
  getTripMoneySettings,
  ensureTripMoneySettings,
} from "@/lib/trip-money-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    await ensureTripMoneySettings();
    const sp = new URL(request.url).searchParams;
    const companyId =
      session.role === "carrier_owner" ? session.companyId : sp.get("companyId") || session.companyId;

    if (session.role === "carrier_owner") {
      const user = await prisma.user.findUnique({
        where: { id: session.id },
        select: { canManageFinance: true },
      });
      const { settings, rows } = await loadCarrierTripMoneyTrips(session.companyId);
      return apiSuccess({
        settings,
        profile: {
          companyName: session.companyName,
          fullName: session.fullName,
          role: session.role,
          canCreate: user?.canManageFinance !== false,
        },
        trips: rows,
      });
    }

    const { settings, rows } = await loadCarrierTripMoneyTrips(companyId);
    return apiSuccess({
      settings,
      profile: {
        companyName: session.companyName,
        fullName: session.fullName,
        role: session.role,
        canCreate: false,
      },
      trips: rows,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST() {
  return apiError("Используйте /api/trip-money/requests", 405);
}

export { decimalToNumber, loadTripMoneyTrip, serializeRequest, serializeTripRow, settlementOf, getTripMoneySettings };
