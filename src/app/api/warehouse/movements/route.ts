import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { WAREHOUSE_READ_ROLES } from "@/lib/warehouse-options";
import { listMovements } from "@/lib/warehouse-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession([...WAREHOUSE_READ_ROLES] as UserRole[]);
    const { searchParams } = new URL(request.url);
    const data = await listMovements(session.companyId, {
      type: searchParams.get("type") || undefined,
      warehouseId: searchParams.get("warehouseId") || undefined,
      sparePartId: searchParams.get("sparePartId") || undefined,
      vehicleId: searchParams.get("vehicleId") || undefined,
      actor: searchParams.get("actor") || undefined,
      from: searchParams.get("from") || undefined,
      to: searchParams.get("to") || undefined,
      page: Number(searchParams.get("page") || 1),
      pageSize: Number(searchParams.get("pageSize") || 25),
    });
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}
