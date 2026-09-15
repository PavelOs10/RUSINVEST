import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { WAREHOUSE_READ_ROLES, WAREHOUSE_WRITE_ROLES } from "@/lib/warehouse-options";
import { cancelPurchase, getPurchase, receivePurchase } from "@/lib/warehouse-docs-service";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...WAREHOUSE_READ_ROLES] as UserRole[]);
    const { id } = await params;
    const purchase = await getPurchase(session.companyId, id);
    if (!purchase) return apiError("Закупка не найдена", 404);
    return apiSuccess({ purchase });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...WAREHOUSE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const action = String(body.action || "");
    if (action === "receive") {
      const purchase = await receivePurchase(session, id);
      return apiSuccess({ purchase });
    }
    if (action === "cancel") {
      const purchase = await cancelPurchase(session, id);
      return apiSuccess({ purchase });
    }
    return apiError("Неизвестное действие");
  } catch (error) {
    return handleApiError(error);
  }
}
