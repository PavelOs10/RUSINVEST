import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { WAREHOUSE_READ_ROLES, WAREHOUSE_WRITE_ROLES } from "@/lib/warehouse-options";
import { listInventories, startInventory } from "@/lib/warehouse-docs-service";

export async function GET() {
  try {
    const session = await requireSession([...WAREHOUSE_READ_ROLES] as UserRole[]);
    const inventories = await listInventories(session.companyId);
    return apiSuccess({ inventories });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...WAREHOUSE_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    const inventory = await startInventory(session, {
      warehouseId: String(body.warehouseId || ""),
      commission: body.commission,
      comment: body.comment,
    });
    return apiSuccess({ inventory }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
