import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { TIRE_READ_ROLES, listVehicleScheme } from "@/lib/tire-service";

export async function GET(_: NextRequest, { params }: { params: Promise<{ vehicleId: string }> }) {
  try {
    const session = await requireSession([...TIRE_READ_ROLES] as UserRole[]);
    const { vehicleId } = await params;
    const scheme = await listVehicleScheme(session, vehicleId);
    return apiSuccess(scheme);
  } catch (error) {
    return handleApiError(error);
  }
}
