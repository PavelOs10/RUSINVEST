import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { WAREHOUSE_READ_ROLES, WAREHOUSE_WRITE_ROLES } from "@/lib/warehouse-options";
import { createPurchase, listPurchaseNeeds, listPurchases } from "@/lib/warehouse-docs-service";

export async function GET() {
  try {
    const session = await requireSession([...WAREHOUSE_READ_ROLES] as UserRole[]);
    const [needs, purchases] = await Promise.all([
      listPurchaseNeeds(session.companyId),
      listPurchases(session.companyId),
    ]);
    return apiSuccess({ needs, purchases });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...WAREHOUSE_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    const purchase = await createPurchase(session, {
      warehouseId: String(body.warehouseId || ""),
      supplier: body.supplier,
      comment: body.comment,
      bankTransactionId: body.bankTransactionId || null,
      items: Array.isArray(body.items) ? body.items : [],
    });
    return apiSuccess({ purchase }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
