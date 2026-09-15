import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { WAREHOUSE_READ_ROLES } from "@/lib/warehouse-options";
import { listWarehouseRows } from "@/lib/warehouse-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession([...WAREHOUSE_READ_ROLES] as UserRole[]);
    const { searchParams } = new URL(request.url);
    const data = await listWarehouseRows(session.companyId, {
      q: searchParams.get("q") || undefined,
      category: searchParams.get("category") || undefined,
      manufacturer: searchParams.get("manufacturer") || undefined,
      warehouseId: searchParams.get("warehouseId") || undefined,
      stock: searchParams.get("stock") || undefined,
      needsPurchase: searchParams.get("needsPurchase") === "1",
      archived: searchParams.get("archived") === "1",
      page: Number(searchParams.get("page") || 1),
      pageSize: Number(searchParams.get("pageSize") || 25),
    });
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}
