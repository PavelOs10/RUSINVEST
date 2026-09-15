import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  ACCIDENT_READ_ROLES,
  ACCIDENT_WRITE_ROLES,
  createAccident,
  listAccidents,
} from "@/lib/accident-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(ACCIDENT_READ_ROLES);
    const { searchParams } = new URL(request.url);
    const result = await listAccidents(session, {
      q: searchParams.get("q"),
      status: searchParams.get("status"),
      kpi: searchParams.get("kpi"),
      tab: searchParams.get("tab"),
      eventType: searchParams.get("eventType"),
      vehicleId: searchParams.get("vehicleId"),
      driverId: searchParams.get("driverId"),
      insurer: searchParams.get("insurer"),
      vehicleState: searchParams.get("vehicleState"),
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      missingDocs: searchParams.get("missingDocs"),
      overdue: searchParams.get("overdue"),
    });
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(ACCIDENT_WRITE_ROLES);
    const body = await request.json();
    const accident = await createAccident(session, body);
    return apiSuccess({ accident }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
