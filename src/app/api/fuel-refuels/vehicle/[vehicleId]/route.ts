import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { FUEL_READ_ROLES, vehicleFuelContext } from "@/lib/fuel-control-service";

export async function GET(request: NextRequest, { params }: { params: Promise<{ vehicleId: string }> }) {
  try {
    const session = await requireSession([...FUEL_READ_ROLES] as UserRole[]);
    const { vehicleId } = await params;
    const { searchParams } = new URL(request.url);
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const fromDate = from ? (from.length === 10 ? new Date(`${from}T00:00:00+03:00`) : new Date(from)) : undefined;
    const toDate = to ? (to.length === 10 ? new Date(`${to}T23:59:59.999+03:00`) : new Date(to)) : undefined;
    const ctx = await vehicleFuelContext(session.companyId, vehicleId, fromDate, toDate);
    if (!ctx) return apiError("ТС не найдено", 404);
    return apiSuccess({ context: ctx });
  } catch (error) {
    return handleApiError(error);
  }
}
