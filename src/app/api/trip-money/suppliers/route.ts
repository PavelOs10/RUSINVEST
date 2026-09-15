import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { listTripMoneySuppliers } from "@/lib/trip-money-service";

export async function GET(request: NextRequest) {
  try {
    await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    const category = new URL(request.url).searchParams.get("category") || "";
    const suppliers = await listTripMoneySuppliers(category || undefined);
    return apiSuccess({ suppliers });
  } catch (error) {
    return handleApiError(error);
  }
}
