import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { listTripProblems, upsertTripProblem } from "@/lib/trip-problem-service";
import type { TripProblemSeverity } from "@prisma/client";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "dispatcher", "carrier_owner", "driver_light"]);
    const { searchParams } = new URL(request.url);
    const rows = await listTripProblems({
      session,
      status: searchParams.get("status") || undefined,
      tripId: searchParams.get("tripId") || undefined,
      ownerUserId: searchParams.get("ownerUserId") || undefined,
    });
    return apiSuccess({ problems: rows });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "dispatcher", "carrier_owner", "driver_light"]);
    const body = await request.json();
    const tripId = String(body.tripId || "");
    const title = String(body.title || "").trim();
    if (!tripId) return apiError("Укажите рейс", 400);
    if (title.length < 3) return apiError("Кратко опишите проблему", 400);
    const created = await upsertTripProblem({
      session,
      tripId,
      dedupKey: body.dedupKey ? String(body.dedupKey) : `manual:${tripId}:${title.slice(0, 80).toLowerCase()}`,
      title,
      description: body.description ? String(body.description) : null,
      severity: (body.severity as TripProblemSeverity) || "medium",
    });
    return apiSuccess({ problem: created }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
